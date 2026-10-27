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
  ChevronLeft,
  X,
  UserCheck,
  Paperclip,
  Image as ImageIcon,
  Trash2,
  Eye,
  Globe,
  Lock,
  ArrowRight,
  UserPlus,
  AlertCircle,
  ExternalLink,
  ShieldAlert,
  Check,
  Copy,
  Search,
  BookOpen,
  Layers,
  Laptop,
  Sparkles,
  History,
  ChevronDown,
  ChevronUp,
  Sliders,
  Archive,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SlaPolicyModal } from "@/components/admin/SlaPolicyModal";
import { TeamArchiveModal } from "@/components/admin/TeamArchiveModal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { LockedControl, LockedButton } from "@/components/admin/LockedControl";
import { formatMoney } from "@/lib/payments/regional";

interface Ticket {
  id: string;
  reference?: string;
  isUnread?: boolean;
  pricingRegionFormatted?: string;
  walletBalanceFormatted?: string;
  sessionSummary?: string;
  subject: string;
  category?: string;
  status: string;
  priority: string;
  updatedAt: string;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    status?: string;
    createdAt?: string;
    pricingRegion?: string;
    tierName?: string | null;
    enrollmentsCount?: number;
    walletBalance?: number | null;
    walletCurrency?: string;
  };
  assignedTo: {
    id: string;
    name: string | null;
    email: string | null;
    role: string;
  } | null;
  course?: { id: string; title: string; slug: string } | null;
  lastMessage?: {
    id: string;
    body: string;
    senderType: string;
    isInternalNote: boolean;
    createdAt: string;
  } | null;
  slaBreached?: boolean;
  slaStatus?: "HEALTHY" | "WARNING" | "BREACHED";
  slaRemainingMs?: number;
  operationalTeam?: string | null;
  _count?: {
    messages: number;
    attachments: number;
  };
}

export type PrimarySupportView = "ACTIVE" | "RESOLVED" | "ME" | "URGENT_HIGH";

const PRIMARY_SUPPORT_VIEWS: { id: PrimarySupportView; label: string }[] = [
  { id: "ACTIVE", label: "Active" },
  { id: "RESOLVED", label: "Resolved" },
  { id: "ME", label: "Assigned to Me" },
  { id: "URGENT_HIGH", label: "Urgent & High" },
];


const ESCALATION_CATEGORIES = [
  {
    id: "REGION_CURRENCY",
    label: "Region / Currency",
    description: "Regional pricing discrepancies, student country updates, or currency mismatches.",
    requiredCapability: "users.detail.region.manage",
  },
  {
    id: "PAYMENT_INVOICE",
    label: "Payment / Invoice",
    description: "Bank transfer verification, receipt auditing, or order payment reconciliations.",
    requiredCapability: "commerce.payments.review_offline",
  },
  {
    id: "MEMBERSHIP_SUBSCRIPTION",
    label: "Membership / Subscription",
    description: "Membership access passes, entitlement discrepancies, or subscriber tier adjustments.",
    requiredCapability: "commerce.tiers.edit_metadata",
  },
  {
    id: "ACCOUNT_SECURITY",
    label: "Account / Security",
    description: "Account lockouts, suspension appeals, suspicious logins, or security anomalies.",
    requiredCapability: "users.detail.account.suspend",
  },
  {
    id: "COURSE_VIDEO",
    label: "Course / Video",
    description: "Curriculum access issues, DRM video streaming errors, or lecture asset problems.",
    requiredCapability: "content.curriculum.sections.edit",
  },
  {
    id: "OTHER_SENIOR",
    label: "Other / Senior Support",
    description: "Complex inquiries, multi-issue cases, or general escalation to senior operations lead.",
    requiredCapability: "support.ticket.assign_agent",
  },
];

const CATEGORY_LABELS: Record<string, string> = {
  COURSE_VIDEO: "Video & Course",
  ACCOUNT_REGION: "Account / Regional Pricing",
  ACCOUNT: "Account & Verification",
  PAYMENT: "Payment & Order",
  WALLET: "Wallet & Top-Up",
  SUBSCRIPTION: "Membership",
  TECHNICAL: "Technical",
  OTHER: "General",
};

const STATUS_CONFIGS: Record<string, { label: string; badgeClass: string }> = {
  OPEN: { label: "Open", badgeClass: "bg-blue-500/10 text-blue-400 border-blue-500/30" },
  IN_PROGRESS: { label: "In Progress", badgeClass: "bg-cyan-500/10 text-cyan-400 border-cyan-500/30" },
  WAITING_FOR_USER: { label: "Waiting on User", badgeClass: "bg-purple-500/10 text-purple-300 border-purple-500/30" },
  WAITING_FOR_SUPPORT: { label: "Waiting on Staff", badgeClass: "bg-amber-500/10 text-amber-400 border-amber-500/30" },
  RESOLVED: { label: "Resolved", badgeClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" },
  CLOSED: { label: "Closed", badgeClass: "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-300" },
};

const PRIORITY_CONFIGS: Record<string, { label: string; badgeClass: string }> = {
  URGENT: { label: "Urgent", badgeClass: "bg-red-500/20 text-red-300 border-red-500/40" },
  HIGH: { label: "High", badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  NORMAL: { label: "Normal", badgeClass: "dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 dark:border-[#272732] border-stone-300" },
  LOW: { label: "Low", badgeClass: "dark:bg-[#12121a] bg-stone-50 text-stone-400 dark:text-stone-500 dark:border-[#272732] border-stone-200" },
};

interface StaffUser {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  activeTicketsCount?: number;
  permissions?: string[];
}

export default function AdminSupportPage() {
  const { hasPermission, hasCapability } = useAdminPermissions();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffUser[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [permissions, setPermissions] = useState({
    canAssign: true,
    canResolve: true,
    canManageWallet: false,
    canViewFinancialContext: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [primaryView, setPrimaryView] = useState<PrimarySupportView>("ACTIVE");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [assignedFilter, setAssignedFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [slaFilter, setSlaFilter] = useState("ALL");
  const [queueCounts, setQueueCounts] = useState<{
    ACTIVE: number;
    RESOLVED: number;
    ME: number;
    URGENT_HIGH: number;
  }>({ ACTIVE: 0, RESOLVED: 0, ME: 0, URGENT_HIGH: 0 });

  // Selected ticket for conversation
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);

  // Composition State
  const [replyMode, setReplyMode] = useState<"PUBLIC" | "INTERNAL">("PUBLIC");
  const [replyText, setReplyText] = useState("");
  const [nextStatusOnSend, setNextStatusOnSend] = useState("DEFAULT");
  const [sendingReply, setSendingReply] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<any[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [enlargedImage, setEnlargedImage] = useState<{ src: string; title: string } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // Student 360 & Timeline State
  const [student360Open, setStudent360Open] = useState(false);
  const [student360Loading, setStudent360Loading] = useState(false);
  const [studentContextData, setStudentContextData] = useState<any | null>(null);
  const [showTimeline, setShowTimeline] = useState(false);

  // Modals & Panels
  const [queueCollapsed, setQueueCollapsed] = useState(false);
  const [detailsCollapsed, setDetailsCollapsed] = useState(false);
  const [teams, setTeams] = useState<any[]>([]);
  const [slaModalOpen, setSlaModalOpen] = useState(false);
  const [teamToArchive, setTeamToArchive] = useState<any | null>(null);

  const [takeOverConfirmOpen, setTakeOverConfirmOpen] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferStaffId, setTransferStaffId] = useState("");
  const [transferHandoffNote, setTransferHandoffNote] = useState("");
  const [transferring, setTransferring] = useState(false);

  // Simplified Escalation State (Part 3 RC Correction)
  const [escalateModalOpen, setEscalateModalOpen] = useState(false);
  const [escalateCategory, setEscalateCategory] = useState("REGION_CURRENCY");
  const [escalateReason, setEscalateReason] = useState("");
  const [escalatePriority, setEscalatePriority] = useState("NORMAL");
  const [escalateStaffId, setEscalateStaffId] = useState("");
  const [showAdvancedRouting, setShowAdvancedRouting] = useState(false);
  const [escalating, setEscalateing] = useState(false);

  // Mobile column switch
  const [mobileView, setMobileView] = useState<"QUEUE" | "THREAD" | "CONTEXT">("QUEUE");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchTickets = async () => {
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        priority: priorityFilter,
        assignedTo: assignedFilter,
      });
      if (categoryFilter !== "ALL") {
        params.set("category", categoryFilter);
      }
      if (slaFilter !== "ALL") {
        params.set("slaStatus", slaFilter);
      }
      if (searchQuery.trim()) {
        params.set("q", searchQuery.trim());
      }

      const res = await fetch(`/api/admin/support?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load support queue");
      setTickets(data.tickets || []);
      setStaffMembers(data.staffMembers || []);
      setTeams(data.teams || []);
      setCurrentUserId(data.currentUserId);
      if (data.permissions) {
        setPermissions(data.permissions);
      }
      if (data.queueCounts) {
        setQueueCounts(data.queueCounts);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };


  const fetchThread = async (id: string, isSilent = false) => {
    if (!isSilent) setLoadingThread(true);
    try {
      const res = await fetch(`/api/support/${id}`);
      const data = await res.json();
      if (res.ok && data.conversation) {
        setSelectedTicket((prev: any) => {
          if (scrollContainerRef.current) {
            const el = scrollContainerRef.current;
            const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
            const prevCount = prev?.messages?.length || 0;
            const newCount = data.conversation.messages?.length || 0;

            if (newCount > prevCount && isNearBottom) {
              setTimeout(() => {
                messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
              }, 60);
            }
          }
          return data.conversation;
        });
      }
    } catch (err) {
      console.error("[Fetch Thread Error]:", err);
    } finally {
      if (!isSilent) setLoadingThread(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [statusFilter, priorityFilter, assignedFilter, categoryFilter, slaFilter]);


  // Debounced search
  useEffect(() => {
    const handler = setTimeout(() => {
      fetchTickets();
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  useEffect(() => {
    if (selectedTicketId) {
      setPendingAttachments([]);
      fetchThread(selectedTicketId, false);
      setMobileView("THREAD");
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
      }, 120);
    } else {
      setSelectedTicket(null);
      setPendingAttachments([]);
      setMobileView("QUEUE");
    }
  }, [selectedTicketId]);

  // Live polling revalidation
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchTickets();
        if (selectedTicketId) {
          fetchThread(selectedTicketId, true);
        }
      }
    }, 4000);

    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        fetchTickets();
        if (selectedTicketId) {
          fetchThread(selectedTicketId, true);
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
  }, [selectedTicketId, statusFilter, priorityFilter, assignedFilter, categoryFilter, slaFilter, searchQuery]);


  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedTicketId) return;

    if (file.size > 5 * 1024 * 1024) {
      alert("Image file size exceeds the 5 MB limit.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      alert("Only JPG, PNG, and WEBP images are supported.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/support/${selectedTicketId}/attachments`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.attachment) {
        setPendingAttachments((prev) => [...prev, data.attachment]);
      } else {
        alert(data.error || "Couldn't upload image. Please try again.");
      }
    } catch (err: any) {
      alert("Couldn't upload image. Please try again.");
    } finally {
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemovePendingAttachment = (attId: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  const handleUpdateStatus = async (ticketId: string, newStatus: string) => {
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status");
      setSuccessMsg(`Ticket status updated to ${STATUS_CONFIGS[newStatus]?.label || newStatus}`);
      fetchTickets();
      if (selectedTicketId === ticketId) {
        fetchThread(ticketId);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleUpdatePriority = async (ticketId: string, newPriority: string) => {
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, priority: newPriority }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update priority");
      setSuccessMsg(`Ticket priority updated to ${newPriority}`);
      fetchTickets();
      if (selectedTicketId === ticketId) {
        fetchThread(ticketId);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleClaimTicket = async (ticketId: string) => {
    if (!currentUserId) return;
    try {
      const current = tickets.find((t) => t.id === ticketId);
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId,
          assignedToId: currentUserId,
          expectedPreviousAssigneeId: current?.assignedTo?.id || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to claim ticket");
      setSuccessMsg("Ticket claimed and assigned to you.");
      fetchTickets();
      if (selectedTicketId === ticketId) {
        fetchThread(ticketId);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleConfirmTakeOver = async () => {
    if (!selectedTicketId || !currentUserId) return;
    try {
      const current = tickets.find((t) => t.id === selectedTicketId);
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selectedTicketId,
          assignedToId: currentUserId,
          expectedPreviousAssigneeId: current?.assignedTo?.id || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to take over ticket");
      setTakeOverConfirmOpen(false);
      setSuccessMsg("Ticket successfully taken over and assigned to you.");
      fetchTickets();
      fetchThread(selectedTicketId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId || !transferStaffId) return;
    setTransferring(true);
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selectedTicketId,
          action: "TRANSFER",
          transferToStaffId: transferStaffId,
          handoffNote: transferHandoffNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to transfer ticket");
      setTransferModalOpen(false);
      setTransferStaffId("");
      setTransferHandoffNote("");
      setSuccessMsg("Ticket successfully transferred with handoff note.");
      fetchTickets();
      fetchThread(selectedTicketId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setTransferring(false);
    }
  };

  const handleExecuteEscalate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedTicketId || !escalateReason.trim()) return;
    setEscalateing(true);
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selectedTicketId,
          action: "ESCALATE",
          escalationCategory: escalateCategory,
          escalationReason: escalateReason.trim(),
          priority: escalatePriority,
          escalateToStaffId: escalateStaffId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to escalate ticket");
      setEscalateModalOpen(false);
      setEscalateReason("");
      setEscalateStaffId("");
      setEscalatePriority("NORMAL");
      setShowAdvancedRouting(false);
      setSuccessMsg("Ticket successfully escalated to specialist.");
      fetchTickets();
      fetchThread(selectedTicketId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEscalateing(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!replyText.trim() && pendingAttachments.length === 0) || !selectedTicketId) return;

    setSendingReply(true);
    setError(null);
    try {
      const isInternal = replyMode === "INTERNAL";
      const statusUpdate = nextStatusOnSend !== "DEFAULT" ? nextStatusOnSend : undefined;

      const res = await fetch(`/api/support/${selectedTicketId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: replyText,
          attachmentIds: pendingAttachments.map((a) => a.id),
          isInternalNote: isInternal,
          statusUpdate,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setReplyText("");
        setPendingAttachments([]);
        setNextStatusOnSend("DEFAULT");
        setSuccessMsg(isInternal ? "Internal note added." : "Reply sent to student.");
        await fetchThread(selectedTicketId, true);
        fetchTickets();
        setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 50);
      } else {
        setError(data.error || "Failed to post message");
      }
    } catch (err: any) {
      setError(err.message || "Failed to post message");
    } finally {
      setSendingReply(false);
    }
  };

  const copyTicketReference = (refText: string) => {
    navigator.clipboard.writeText(refText);
    setCopiedRef(refText);
    setCopiedId(true);
    setTimeout(() => {
      setCopiedRef(null);
      setCopiedId(false);
    }, 2000);
  };

  const copyTicketId = (id: string) => {
    const ref = `#${id.slice(-6).toUpperCase()}`;
    copyTicketReference(ref);
  };

  const openEscalateModal = () => {
    if (!selectedTicket) return;
    const defaultCat = ESCALATION_CATEGORIES[0];
    setEscalateCategory(defaultCat.id);
    setEscalatePriority(selectedTicket.priority || "NORMAL");
    setEscalateReason("");
    setEscalateStaffId("");
    setShowAdvancedRouting(false);
    setEscalateModalOpen(true);
  };

  const handleSelectPrimaryView = (view: PrimarySupportView) => {
    setPrimaryView(view);
    if (view === "ACTIVE") {
      setStatusFilter("ACTIVE");
      setPriorityFilter("ALL");
      setAssignedFilter("ALL");
    } else if (view === "RESOLVED") {
      setStatusFilter("RESOLVED");
      setPriorityFilter("ALL");
      setAssignedFilter("ALL");
    } else if (view === "ME") {
      setStatusFilter("ACTIVE");
      setPriorityFilter("ALL");
      setAssignedFilter("ME");
    } else if (view === "URGENT_HIGH") {
      setStatusFilter("ACTIVE");
      setPriorityFilter("URGENT_HIGH");
      setAssignedFilter("ALL");
    }
  };

  const openStudentContext = async (ticketId: string) => {
    setStudent360Open(true);
    setStudent360Loading(true);
    try {
      const res = await fetch(`/api/admin/support/student-context?ticketId=${encodeURIComponent(ticketId)}`);
      const data = await res.json();
      if (res.ok && data.student) {
        setStudentContextData(data);
      } else {
        setStudentContextData(null);
      }
    } catch (err) {
      console.error("Failed to load Student Support context:", err);
      setStudentContextData(null);
    } finally {
      setStudent360Loading(false);
    }
  };

  const displayedTickets = tickets;


  const activeSelected = tickets.find((t) => t.id === selectedTicketId) || selectedTicket;

  return (
    <div className="flex flex-col h-[calc(100vh-80px)] overflow-hidden dark:bg-[#181824] bg-stone-50 text-stone-900 dark:text-stone-100">
      {/* Top Bar Notifications */}
      {error && (
        <div className="px-4 py-2.5 bg-red-950/80 border-b border-red-800/80 text-xs text-red-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-stone-500 dark:text-stone-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-4 py-2 bg-emerald-950/80 border-b border-emerald-800/80 text-xs text-emerald-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-stone-500 dark:text-stone-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main 3-Column Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* COLUMN 1: TICKET QUEUE */}
        {/* COLUMN 1: TICKET QUEUE (Collapsible ~28-30% - Bug #4) */}
        <div
          className={`${
            mobileView === "QUEUE" ? "flex" : "hidden md:flex"
          } ${
            queueCollapsed ? "w-14 shrink-0" : "w-full md:w-80 xl:w-[28%] min-w-[280px] max-w-[420px] shrink-0"
          } flex-col border-r dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-50 overflow-hidden transition-all duration-200`}
        >
          {queueCollapsed ? (
            <div className="h-full flex flex-col items-center py-4 justify-between dark:bg-[#181824] bg-stone-50">
              <div className="flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => setQueueCollapsed(false)}
                  title="Expand Ticket Queue"
                  className="p-2 text-stone-500 dark:text-stone-400 hover:text-white hover:dark:bg-[#181824] hover:bg-stone-100 rounded-lg cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5 text-purple-400" />
                </button>
                <div className="w-8 h-8 rounded-lg bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-xs font-mono font-bold text-purple-300">
                  {tickets.length}
                </div>
              </div>
              <button
                type="button"
                onClick={fetchTickets}
                title="Refresh Queue"
                className="p-2 text-stone-400 dark:text-stone-500 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              {/* Queue Header & Search */}
              <div className="p-3.5 border-b dark:border-[#272732] border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h1 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
                    <LifeBuoy className="w-4 h-4 text-purple-400" />
                    Support Queue
                  </h1>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-stone-400 dark:text-stone-500 font-mono">
                      {tickets.length} ticket{tickets.length !== 1 ? "s" : ""}
                    </span>
                    <button
                      onClick={fetchTickets}
                      className="p-1 text-stone-500 dark:text-stone-400 hover:text-white rounded hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors"
                      title="Refresh"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueueCollapsed(true)}
                      className="hidden md:flex p-1 text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:text-stone-300 rounded hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors"
                      title="Collapse Queue"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-stone-400 dark:text-stone-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, subject, student..."
                className="w-full pl-8 pr-7 py-1.5 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:border-purple-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-2 text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:text-stone-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 4 Primary Views with Badge Counts */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200 text-[11px]">
              {PRIMARY_SUPPORT_VIEWS.map((v) => {
                const count = queueCounts[v.id] ?? 0;
                const isActive = primaryView === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleSelectPrimaryView(v.id)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                      isActive
                        ? "bg-purple-600 text-white shadow-xs font-semibold"
                        : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100"
                    }`}
                  >
                    <span>{v.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                        isActive ? "bg-purple-800 text-purple-100" : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Secondary Filter Controls */}
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <select
                value={assignedFilter}
                onChange={(e) => setAssignedFilter(e.target.value)}
                className="px-2 py-1 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-stone-700 dark:text-stone-300 text-[11px] focus:outline-none focus:border-purple-500"
              >
                <option value="ALL">All Assignees</option>
                <option value="ME">Assigned to Me</option>
                <option value="UNASSIGNED">Unassigned</option>
                {staffMembers.map((sm) => (
                  <option key={sm.id} value={sm.id}>
                    {sm.name || sm.email} ({sm.activeTicketsCount || 0})
                  </option>
                ))}
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="px-2 py-1 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-stone-700 dark:text-stone-300 text-[11px] focus:outline-none focus:border-purple-500"
              >
                <option value="ALL">All Priorities</option>
                <option value="URGENT">Urgent</option>
                <option value="HIGH">High</option>
                <option value="NORMAL">Normal</option>
                <option value="LOW">Low</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2 py-1 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-stone-700 dark:text-stone-300 text-[11px] focus:outline-none focus:border-purple-500"
              >
                <option value="ALL">All Categories</option>
                <option value="ACCOUNT">Account</option>
                <option value="COURSE_VIDEO">Video & Course</option>
                <option value="PAYMENT">Payment</option>
                <option value="WALLET">Wallet</option>
                <option value="SUBSCRIPTION">Membership</option>
                <option value="TECHNICAL">Technical</option>
                <option value="OTHER">Other</option>
              </select>

              <select
                value={slaFilter}
                onChange={(e) => setSlaFilter(e.target.value)}
                className="px-2 py-1 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-stone-700 dark:text-stone-300 text-[11px] focus:outline-none focus:border-purple-500"
              >
                <option value="ALL">All SLA Status</option>
                <option value="BREACHED">Breached</option>
                <option value="APPROACHING_BREACH">Approaching Breach</option>
                <option value="ON_TRACK">Healthy / On Track</option>
              </select>
            </div>

          </div>

          {/* Ticket List Cards */}
          <div className="flex-1 overflow-y-auto divide-y dark:divide-[#272732] divide-stone-200">
            {loading ? (
              <div className="p-8 text-center text-stone-400 dark:text-stone-500 text-xs flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                <span>Loading tickets...</span>
              </div>
            ) : displayedTickets.length === 0 ? (
              <div className="p-8 text-center text-stone-400 dark:text-stone-500 text-xs">
                No tickets match the current queue filters.
              </div>
            ) : (
              displayedTickets.map((t) => {
                const isSelected = t.id === selectedTicketId;
                const isUrgent = t.priority === "URGENT";
                const statusCfg = STATUS_CONFIGS[t.status] || { label: t.status, badgeClass: "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400" };
                const isAssignedToMe = t.assignedTo?.id === currentUserId;
                const humanRef = t.reference || `#${t.id.slice(-6).toUpperCase()}`;

                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`p-3.5 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-purple-950/40 border-l-4 border-l-purple-500"
                        : "hover:dark:bg-[#12121a] hover:bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {t.isUnread && (
                          <span
                            className="w-2 h-2 rounded-full bg-violet-400 ring-4 ring-violet-500/20 shrink-0 animate-pulse"
                            title="Unread updates from student"
                          />
                        )}
                        <span className="px-1.5 py-0.5 rounded dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-[10px] font-mono text-stone-700 dark:text-stone-300 shrink-0">
                          {humanRef}
                        </span>
                        <span className="font-semibold text-xs text-stone-900 dark:text-white truncate">
                          {t.user.name || "Student"}
                        </span>
                      </div>
                      <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono shrink-0">
                        {new Date(t.updatedAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    <div className="text-xs text-stone-700 dark:text-stone-300 font-medium line-clamp-1 mt-1">
                      {t.subject}
                    </div>

                    {t.lastMessage && (
                      <div className="text-[11px] text-stone-400 dark:text-stone-500 line-clamp-1 mt-1 flex items-center gap-1">
                        {t.lastMessage.isInternalNote && (
                          <span className="text-[10px] text-amber-400 font-bold">[NOTE]</span>
                        )}
                        <span>{t.lastMessage.body}</span>
                      </div>
                    )}

                    {/* Metadata Badges */}
                    <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${statusCfg.badgeClass}`}>
                        {statusCfg.label}
                      </span>

                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border flex items-center gap-1 ${
                          isUrgent
                            ? "bg-red-500/20 text-red-300 border-red-500/40"
                            : PRIORITY_CONFIGS[t.priority]?.badgeClass || "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
                        }`}
                      >
                        {isUrgent && <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />}
                        {t.priority}
                      </span>

                      {t.assignedTo ? (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                            isAssignedToMe
                              ? "bg-purple-500/10 text-purple-300 border-purple-500/30"
                              : "dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-200"
                          }`}
                        >
                          {isAssignedToMe ? "You" : t.assignedTo.name || t.assignedTo.email}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                          Unassigned
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
            </>
          )}
        </div>

        {/* RIGHT AREA: CONVERSATION & DETAILS OR UNIFIED OPERATIONAL COMMAND CENTER (Bug #4 Fix) */}
        {!selectedTicketId ? (
          /* UNIFIED OPERATIONAL COMMAND CENTER WORKSPACE */
          <div className="flex-1 flex flex-col overflow-y-auto dark:bg-[#181824] bg-stone-50 p-6 lg:p-8 space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b dark:border-[#272732] border-stone-200">
              <div>
                <h2 className="text-xl font-bold text-stone-900 dark:text-white flex items-center gap-2.5">
                  <LifeBuoy className="w-6 h-6 text-purple-400" />
                  Support Operations 2.0 Command Center
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  Real-time ticket triage, SLA monitoring, and operational team routing.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSlaModalOpen(true)}
                  className="px-3 py-1.5 bg-purple-600/10 hover:bg-purple-600/20 border border-purple-500/30 rounded-xl text-xs font-medium text-purple-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5 text-purple-400" />
                  <span>SLA Policies</span>
                </button>
                <button
                  type="button"
                  onClick={fetchTickets}
                  className="px-3 py-1.5 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl text-xs font-medium text-stone-700 dark:text-stone-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh Queue</span>
                </button>
              </div>
            </div>

            {/* 4 KPI Metric Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-2">
                  <span>Total Active</span>
                  <MessageSquare className="w-4 h-4 text-purple-400" />
                </div>
                <div className="text-2xl font-bold text-white font-mono">
                  {tickets.filter((t) => !["RESOLVED", "CLOSED"].includes(t.status)).length}
                </div>
                <div className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">In progress & waiting</div>
              </div>

              <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-2">
                  <span>Waiting on Staff</span>
                  <Clock className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-2xl font-bold text-amber-400 font-mono">
                  {tickets.filter((t) => t.status === "WAITING_FOR_SUPPORT" || t.isUnread).length}
                </div>
                <div className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">Needs attention</div>
              </div>

              <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-2">
                  <span>Escalated & High SLA</span>
                  <ShieldAlert className="w-4 h-4 text-red-400" />
                </div>
                <div className="text-2xl font-bold text-red-400 font-mono">
                  {tickets.filter((t) => t.priority === "URGENT" || t.priority === "HIGH" || t.slaBreached).length}
                </div>
                <div className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">Specialist handling</div>
              </div>

              <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-2">
                  <span>Unassigned</span>
                  <UserPlus className="w-4 h-4 text-cyan-400" />
                </div>
                <div className="text-2xl font-bold text-cyan-400 font-mono">
                  {tickets.filter((t) => !t.assignedTo).length}
                </div>
                <div className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">Ready to claim</div>
              </div>
            </div>

            {/* Fast Triage Action Strip */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-950/30 via-zinc-900/40 to-zinc-900/60 border border-purple-800/30 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-white">Fast Queue Triage</div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">
                  Select a quick filter or claim next available student ticket automatically.
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const nextUnassigned = tickets.find((t) => !t.assignedTo && !["RESOLVED", "CLOSED"].includes(t.status));
                    if (nextUnassigned) {
                      setSelectedTicketId(nextUnassigned.id);
                    } else {
                      setAssignedFilter("UNASSIGNED");
                    }
                  }}
                  className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-purple-900/30 transition-colors cursor-pointer"
                >
                  Triage First Unassigned Ticket ↗
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPrimaryView("ME")}
                  className="px-3.5 py-1.5 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-300 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                >
                  My Inquiries ({queueCounts.ME ?? tickets.filter((t) => t.assignedTo?.id === currentUserId).length})
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPrimaryView("URGENT_HIGH")}
                  className="px-3.5 py-1.5 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-300 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                >
                  Urgent & High SLA ({queueCounts.URGENT_HIGH ?? 0})
                </button>
              </div>

            </div>

            {/* Dual Grid: Teams & Active Roster */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Teams Card */}
              <div className="p-5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-purple-400" />
                    <span>Operational Support Teams</span>
                  </div>
                  <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">Routing Only (Zero Security Perms)</span>
                </div>
                {teams.length === 0 ? (
                  <div className="text-stone-400 dark:text-stone-500 text-xs py-4 text-center">No operational teams configured yet.</div>
                ) : (
                  <div className="divide-y dark:divide-[#272732] divide-stone-200 max-h-56 overflow-y-auto">
                    {teams.map((tm: any) => (
                      <div key={tm.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                            <span>{tm.name}</span>
                            <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">({tm.code})</span>
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[10px] text-stone-400 dark:text-stone-500">Routing:</span>
                            <select
                              value={tm.assignmentStrategy || "MANUAL"}
                              onChange={async (e) => {
                                const newStrat = e.target.value;
                                await fetch("/api/admin/staff/teams", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    action: "UPDATE_STRATEGY",
                                    teamId: tm.id,
                                    strategy: newStrat,
                                  }),
                                });
                                fetchTickets();
                              }}
                              className="px-1.5 py-0.5 rounded dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300/60 text-purple-300 font-mono text-[10px] focus:outline-none"
                              title="Operational auto-assignment algorithm"
                            >
                              <option value="MANUAL">MANUAL</option>
                              <option value="ROUND_ROBIN">ROUND_ROBIN</option>
                              <option value="LEAST_ACTIVE">LEAST_ACTIVE</option>
                            </select>
                          </div>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery("");
                              fetchTickets();
                            }}
                            className="px-2 py-1 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 rounded text-[10px] text-stone-700 dark:text-stone-300 font-mono transition-colors"
                          >
                            Filter Queue
                          </button>
                          <button
                            type="button"
                            onClick={() => setTeamToArchive(tm)}
                            className="p-1 hover:bg-red-500/20 text-stone-400 dark:text-stone-500 hover:text-red-400 rounded transition-colors"
                            title="Archive Operational Team"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Online Staff Roster */}
              <div className="p-5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-400" />
                    <span>Active Support Agents</span>
                  </div>
                  <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">{staffMembers.length} active</span>
                </div>
                <div className="divide-y dark:divide-[#272732] divide-stone-200 max-h-56 overflow-y-auto">
                  {staffMembers.map((sm) => (
                    <div key={sm.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-stone-800 dark:text-stone-200 truncate">{sm.name || sm.email}</div>
                        <div className="text-[10px] text-stone-400 dark:text-stone-500 truncate">{sm.role.replace(/_/g, " ")}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
                          {sm.activeTicketsCount || 0} active
                        </span>
                        <span className="w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-emerald-500/20" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* COLUMN 2: CONVERSATION THREAD */}
            <div
              className={`${
                mobileView === "THREAD" ? "flex" : "hidden md:flex"
              } flex-1 flex-col min-w-0 border-r dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white overflow-hidden`}
            >
              {selectedTicket ? (
                <>
                  {/* Thread Header */}
                  <div className="p-3.5 border-b dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-100 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    onClick={() => setMobileView("QUEUE")}
                    className="md:hidden p-1 text-stone-500 dark:text-stone-400 hover:text-white"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-bold text-stone-900 dark:text-white truncate max-w-md">
                        {selectedTicket.subject}
                      </h2>
                      {(() => {
                        const humanRef = selectedTicket.reference || `#${selectedTicket.id.slice(-6).toUpperCase()}`;
                        const isCopied = copiedRef === humanRef;
                        return (
                          <button
                            onClick={() => copyTicketReference(humanRef)}
                            className="px-2 py-0.5 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded text-[10px] font-mono text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 flex items-center gap-1.5 transition-colors"
                            title={`Click to copy ${humanRef}`}
                          >
                            <span>{humanRef}</span>
                            {isCopied ? (
                              <span className="text-emerald-400 font-sans font-semibold flex items-center gap-1">
                                <Check className="w-2.5 h-2.5" />
                                <span>Copied</span>
                              </span>
                            ) : (
                              <Copy className="w-2.5 h-2.5" />
                            )}
                          </button>
                        );
                      })()}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mt-0.5 flex-wrap">
                      <span>{selectedTicket.user?.name || selectedTicket.user?.email}</span>
                      <span>•</span>
                      <span className="text-stone-400 dark:text-stone-500">{CATEGORY_LABELS[selectedTicket.category] || selectedTicket.category}</span>
                      <span>•</span>
                      <span className="text-stone-400 dark:text-stone-500">{new Date(selectedTicket.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {/* SLA Countdown Badge */}
                  {activeSelected?.slaStatus && (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border flex items-center gap-1 ${
                        activeSelected.slaStatus === "BREACHED"
                          ? "bg-red-500/20 text-red-300 border-red-500/40"
                          : activeSelected.slaStatus === "WARNING"
                          ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                          : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                      }`}
                    >
                      <Clock className="w-2.5 h-2.5" />
                      <span>
                        {activeSelected.slaStatus === "BREACHED"
                          ? "SLA BREACHED"
                          : activeSelected.slaStatus === "WARNING"
                          ? "SLA WARNING (<2H)"
                          : "SLA HEALTHY"}
                      </span>
                    </span>
                  )}

                  {/* Operational Team Badge */}
                  {activeSelected?.team && (
                    <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                      Team: {activeSelected.team.name}
                    </span>
                  )}

                  {/* Mobile Context Button */}
                  <button
                    onClick={() => setMobileView("CONTEXT")}
                    className="lg:hidden px-2.5 py-1.5 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 rounded-lg text-xs font-semibold"
                  >
                    Context
                  </button>

                  {/* Desktop Details Panel Collapse Toggle */}
                  <button
                    type="button"
                    onClick={() => setDetailsCollapsed(!detailsCollapsed)}
                    className="hidden lg:flex items-center gap-1 px-2 py-1 text-xs text-stone-500 dark:text-stone-400 hover:text-white dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg transition-colors cursor-pointer"
                    title={detailsCollapsed ? "Expand Details Panel" : "Collapse Details Panel"}
                  >
                    {detailsCollapsed ? <ChevronLeft className="w-3.5 h-3.5 text-purple-400" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    <span className="text-[10px] font-medium">{detailsCollapsed ? "Details" : "Hide"}</span>
                  </button>
                </div>
              </div>

              {/* Legacy Handover Notice Strip */}
              {activeSelected?.handoverSummary && (
                <div className="px-4 py-2 dark:bg-[#12121a] bg-stone-50 border-b dark:border-[#272732] border-stone-200 flex items-center justify-between gap-3 text-xs text-stone-700 dark:text-stone-300 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 font-mono text-[10px] border dark:border-[#272732] border-stone-300 font-semibold">
                      Legacy Handover Note
                    </span>
                    <span className="text-stone-700 dark:text-stone-300">
                      {activeSelected.handoverSummary}
                    </span>
                  </div>
                </div>
              )}

              {/* Regional Pricing Quick Action Banner */}
              {selectedTicket.category === "ACCOUNT_REGION" && (
                <div className="px-4 py-2 bg-amber-950/30 border-b border-amber-800/40 flex items-center justify-between gap-3 text-xs text-amber-200 shrink-0">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      <strong>Regional Pricing Request:</strong> Verify regional credentials on user profile.
                    </span>
                  </div>
                  {hasPermission("users.detail.region.manage") ? (
                    <a
                      href={`/admin/users/${selectedTicket.user?.id}?tab=region-pricing`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white font-medium text-xs rounded-lg transition-colors shrink-0"
                    >
                      Manage Region ↗
                    </a>
                  ) : (
                    <span className="px-2 py-0.5 dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 font-mono text-[10px] rounded border dark:border-[#272732] border-stone-300 shrink-0">
                      Region Edit Restricted
                    </span>
                  )}
                </div>
              )}

              {/* Messages History List */}
              <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
                {loadingThread ? (
                  <div className="h-full flex items-center justify-center text-xs text-stone-400 dark:text-stone-500 gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                    <span>Loading conversation history...</span>
                  </div>
                ) : selectedTicket.messages?.length === 0 ? (
                  <div className="text-center text-xs text-stone-400 dark:text-stone-500 py-12">
                    No messages recorded in this conversation yet.
                  </div>
                ) : (
                  selectedTicket.messages?.map((m: any) => {
                    const isStaff = m.senderRole === "STAFF";
                    const isNote = m.isInternalNote;

                    if (isNote) {
                      return (
                        <div
                          key={m.id}
                          className="my-3 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-300 dark:border-amber-600/50 text-xs shadow-md"
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-amber-800/40 pb-2 mb-2">
                            <div className="flex items-center gap-1.5 font-bold text-amber-300">
                              <Lock className="w-3.5 h-3.5 text-amber-400" />
                              <span>STAFF INTERNAL NOTE (Never Visible to Student)</span>
                            </div>
                            <span className="text-[10px] text-amber-400/80 font-mono">
                              By {m.sender?.name || m.sender?.email || "Staff"} •{" "}
                              {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap text-amber-950 dark:text-amber-100 font-sans leading-relaxed">
                            {m.content}
                          </p>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isStaff ? "items-end" : "items-start"}`}
                      >
                        <div className="flex items-center gap-1.5 mb-1 px-1">
                          {isStaff ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
                          ) : (
                            <User className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                          )}
                          <span className="text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                            {isStaff ? m.sender?.name || "Staff Specialist" : selectedTicket.user?.name || "Student"}
                          </span>
                          {isStaff && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 font-semibold">
                              STAFF
                            </span>
                          )}
                          <span className="text-[10px] text-stone-400 dark:text-stone-500">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <div
                          className={`max-w-xl rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                            isStaff
                              ? "bg-purple-600 text-white rounded-br-xs shadow-md"
                              : "dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-300 text-stone-800 dark:text-stone-200 rounded-bl-xs"
                          }`}
                        >
                          {m.content && <p className="whitespace-pre-wrap">{m.content}</p>}

                          {/* Image Attachments */}
                          {m.attachments && m.attachments.length > 0 && (
                            <div className={`${m.content ? "mt-2.5" : ""} space-y-2`}>
                              {m.attachments.map((att: any) => (
                                <div
                                  key={att.id}
                                  className="overflow-hidden rounded-xl border dark:border-[#272732] border-stone-300/60 dark:bg-[#181824] bg-stone-100 shadow-md max-w-sm"
                                >
                                  {att.isPurged ? (
                                    <div className="p-2.5 text-[11px] text-stone-500 dark:text-stone-400 italic flex items-center gap-2 dark:bg-[#12121a] bg-white">
                                      <Clock className="w-3.5 h-3.5 text-stone-400 dark:text-stone-500 shrink-0" />
                                      <span>[Image purged after 5h per retention policy]</span>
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
                                      <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px] text-stone-700 dark:text-stone-300 dark:bg-[#181824] bg-stone-50/90 border-t dark:border-[#272732] border-stone-200">
                                        <span className="truncate max-w-[180px] font-mono">{att.originalName}</span>
                                        <span className="font-mono text-stone-400 dark:text-stone-500">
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
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Pending Attachment Chips */}
              {pendingAttachments.length > 0 && (
                <div className="px-4 py-2 dark:bg-[#12121a] bg-white border-t dark:border-[#272732] border-stone-200 flex flex-wrap gap-2 shrink-0">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 px-2.5 py-1 rounded-lg dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-300 text-xs text-stone-800 dark:text-stone-200"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                      <span className="font-mono text-[11px] truncate max-w-[160px]">{att.originalName}</span>
                      <button
                        type="button"
                        onClick={() => handleRemovePendingAttachment(att.id)}
                        className="text-stone-500 dark:text-stone-400 hover:text-rose-400 cursor-pointer ml-1"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Bottom Reply Composer */}
              <div className="p-3.5 border-t dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-50 shrink-0 space-y-2.5">
                {/* Segmented Mode Selector: Public Reply vs Internal Note */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 p-0.5 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setReplyMode("PUBLIC")}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        replyMode === "PUBLIC"
                          ? "bg-purple-600 text-white shadow-sm shadow-purple-900/30"
                          : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                      }`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Public Reply</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyMode("INTERNAL")}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        replyMode === "INTERNAL"
                          ? "bg-amber-600 text-white shadow-sm shadow-amber-900/30"
                          : "text-stone-500 dark:text-stone-400 hover:text-amber-400"
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Internal Note</span>
                    </button>

                    <button
                      type="button"
                      disabled={!hasCapability("support.ticket.macros.manage")}
                      onClick={() => {
                        setReplyText((prev) => (prev ? prev + "\nHello! Thank you for reaching out to Edclipse Support. How can we assist you today?" : "Hello! Thank you for reaching out to Edclipse Support. How can we assist you today?"));
                      }}
                      title={hasCapability("support.ticket.macros.manage") ? "Insert Quick-Reply Canned Macro" : "Macro capability restricted"}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        hasCapability("support.ticket.macros.manage")
                          ? "dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 hover:text-white cursor-pointer"
                          : "dark:bg-[#181824] bg-stone-100/40 text-zinc-600 cursor-not-allowed"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>Canned Macro</span>
                    </button>
                  </div>

                  {/* Status On Send Dropdown */}
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-stone-400 dark:text-stone-500 text-[11px] hidden sm:inline">On Send:</span>
                    <select
                      value={nextStatusOnSend}
                      onChange={(e) => setNextStatusOnSend(e.target.value)}
                      className="px-2.5 py-1 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-xs text-stone-700 dark:text-stone-300 focus:outline-none focus:border-purple-500"
                    >
                      <option value="DEFAULT">
                        {replyMode === "PUBLIC" ? "Waiting on Student" : "Keep Current Status"}
                      </option>
                      <option value="WAITING_FOR_SUPPORT">Waiting on Staff</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="RESOLVED">Mark Resolved</option>
                    </select>
                  </div>
                </div>

                {/* Internal Note Banner Warning */}
                {replyMode === "INTERNAL" && (
                  <div className="px-3 py-1.5 bg-amber-950/30 border border-amber-800/40 rounded-lg flex items-center gap-2 text-[11px] text-amber-300">
                    <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    <span>Internal Note: Private to platform staff. Never visible to students or sent via email.</span>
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
                    className="p-2.5 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#12121a] hover:bg-stone-200 border dark:border-[#272732] border-stone-200 rounded-xl transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    title="Attach Image (Max 5 MB - JPG, PNG, WEBP)"
                  >
                    {uploadingAttachment ? (
                      <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                    ) : (
                      <Paperclip className="w-4 h-4" />
                    )}
                  </button>

                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={
                      replyMode === "PUBLIC"
                        ? "Write official reply to student..."
                        : "Write staff-only internal note..."
                    }
                    className={`flex-1 p-2.5 dark:bg-[#12121a] bg-stone-50 border rounded-xl text-stone-900 dark:text-white text-xs focus:outline-none focus:ring-1 resize-none placeholder-zinc-500 ${
                      replyMode === "INTERNAL"
                        ? "border-amber-800/60 focus:border-amber-500 focus:ring-amber-500 bg-amber-950/10"
                        : "dark:border-[#272732] border-stone-200 focus:border-purple-500 focus:ring-purple-500"
                    }`}
                  />

                  <LockedButton
                    capability={replyMode === "INTERNAL" ? "support.ticket.internal_notes.post" : "support.ticket.reply"}
                    type="submit"
                    disabled={sendingReply || (!replyText.trim() && pendingAttachments.length === 0)}
                    className={`px-4 py-2.5 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-lg flex items-center gap-1.5 transition-colors shrink-0 ${
                      replyMode === "INTERNAL"
                        ? "bg-amber-600 hover:bg-amber-500 shadow-amber-900/30"
                        : "bg-purple-600 hover:bg-purple-500 shadow-purple-900/30"
                    }`}
                  >
                    {sendingReply ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : replyMode === "INTERNAL" ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{replyMode === "INTERNAL" ? "Post Note" : "Send Reply"}</span>
                  </LockedButton>
                </form>
              </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-stone-400 dark:text-stone-500 gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                  <span>Loading ticket thread...</span>
                </div>
              )}
            </div>

            {/* COLUMN 3: CONTEXT & ACTION PANEL (Collapsible ~22-25% - Bug #4 Fix) */}
            {!detailsCollapsed && (
              <div
                className={`${
                  mobileView === "CONTEXT" ? "flex" : "hidden lg:flex"
                } w-full lg:w-80 xl:w-[24%] min-w-[280px] max-w-[380px] flex-col dark:bg-[#181824] bg-stone-50 shrink-0 overflow-y-auto p-4 space-y-5 border-l dark:border-[#272732] border-stone-200 transition-all duration-200`}
              >
                {selectedTicket ? (
                  <>
              {/* Mobile Back to Thread */}
              <button
                onClick={() => setMobileView("THREAD")}
                className="lg:hidden flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 hover:text-white pb-2 border-b dark:border-[#272732] border-stone-200"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back to Conversation</span>
              </button>

              {/* Student Summary Card */}
              <div className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                    Student Details
                  </span>
                  <div className="flex items-center gap-2">
                    <LockedButton
                      capability="support.context.student.open"
                      type="button"
                      onClick={() => openStudentContext(selectedTicket.id)}
                      className="text-[11px] text-violet-400 hover:text-violet-300 flex items-center gap-1 font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-violet-400" />
                      <span>Student Context</span>
                    </LockedButton>
                    <LockedControl capability="users.detail.enter">
                      <a
                        href={`/admin/users/${selectedTicket.user?.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 flex items-center gap-1 font-medium"
                      >
                        <span>Profile</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </LockedControl>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-300 flex items-center justify-center font-bold text-stone-700 dark:text-stone-300 text-sm">
                    {selectedTicket.user?.name ? selectedTicket.user.name.slice(0, 2).toUpperCase() : "ST"}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-xs text-stone-900 dark:text-white truncate">
                      {selectedTicket.user?.name || "Student"}
                    </div>
                    <div className="text-[11px] text-stone-400 dark:text-stone-500 truncate">{selectedTicket.user?.email}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t dark:border-[#272732] border-stone-200 text-xs">
                  <div className="dark:bg-[#181824] bg-stone-100 p-2 rounded-xl">
                    <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Active Tier</span>
                    <span className="font-semibold text-purple-300 text-xs">
                      {activeSelected?.user?.tierName || "None (Student)"}
                    </span>
                  </div>

                  <div className="dark:bg-[#181824] bg-stone-100 p-2 rounded-xl">
                    <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Enrolled Courses</span>
                    <span className="font-semibold text-stone-800 dark:text-stone-200 text-xs">
                      {activeSelected?.user?.enrollmentsCount || 0}
                    </span>
                  </div>

                  <div className="dark:bg-[#181824] bg-stone-100 p-2 rounded-xl">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Pricing Region</span>
                      {hasPermission("users.detail.region.manage") && activeSelected?.user?.id && (
                        <a
                          href={`/admin/users/${activeSelected.user.id}?tab=region-pricing`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[9px] text-amber-400 hover:text-amber-300 font-semibold"
                        >
                          Manage ↗
                        </a>
                      )}
                    </div>
                    <span className="font-semibold text-cyan-300 text-xs uppercase">
                      {(hasPermission("support.context.student.region_view") || hasPermission("users.detail.region.view"))
                        ? activeSelected?.pricingRegionFormatted || activeSelected?.user?.pricingRegion || "—"
                        : "Hidden"}
                    </span>
                  </div>

                  <div className="dark:bg-[#181824] bg-stone-100 p-2 rounded-xl">
                    <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Active Devices</span>
                    <span className="font-semibold text-stone-800 dark:text-stone-200 text-xs">
                      {activeSelected?.sessionSummary || "1 active session"}
                    </span>
                  </div>

                  <div className="dark:bg-[#181824] bg-stone-100 p-2 rounded-xl">
                    <span className="text-[10px] text-stone-400 dark:text-stone-500 block">2FA Status</span>
                    <span className={`font-semibold text-xs ${activeSelected?.user?.mfaEnabled ? "text-emerald-400" : "text-stone-500 dark:text-stone-400"}`}>
                      {activeSelected?.user?.mfaEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>

                  <div className="dark:bg-[#181824] bg-stone-100 p-2 rounded-xl">
                    <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Last Active</span>
                    <span className="font-semibold text-stone-700 dark:text-stone-300 text-xs truncate">
                      {activeSelected?.user?.lastLoginAt ? new Date(activeSelected.user.lastLoginAt).toLocaleDateString() : "Recent"}
                    </span>
                  </div>

                  {permissions.canViewFinancialContext && (
                    <div className="dark:bg-[#181824] bg-stone-100 p-2 rounded-xl col-span-2 flex items-center justify-between">
                      <span className="text-[10px] text-stone-400 dark:text-stone-500">Wallet Balance</span>
                      <span className="font-semibold text-emerald-400 text-xs">
                        {activeSelected?.walletBalanceFormatted ||
                          (activeSelected?.user?.walletBalance !== null && activeSelected?.user?.walletBalance !== undefined
                            ? formatMoney({
                                amountMinor: Math.round(Number(activeSelected.user.walletBalance) * 100),
                                currency: activeSelected.user.walletCurrency || "USD",
                                context: "detailed",
                              })
                            : "—")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Manage Region Deep Link Button */}
                <div className="pt-2 border-t dark:border-[#272732] border-stone-200 flex items-center justify-between">
                  <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">Authoritative Region</span>
                  {hasPermission("users.detail.region.manage") ? (
                    <a
                      href={`/admin/users/${selectedTicket.user?.id}?tab=region-pricing`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Globe className="w-3.5 h-3.5 text-amber-400" />
                      <span>Manage Region ↗</span>
                    </a>
                  ) : (
                    <span className="text-[10px] text-stone-400 dark:text-stone-500 italic">Locked</span>
                  )}
                </div>
              </div>

              {/* Linked Course Card */}
              {activeSelected?.course && (
                <div className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-4 space-y-2">
                  <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
                    Linked Course
                  </span>
                  <div className="text-xs font-semibold text-white">
                    {activeSelected.course.title}
                  </div>
                  <a
                    href={`/admin/courses?courseId=${activeSelected.course.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 pt-1"
                  >
                    <span>Open in Course Builder</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {/* Staff Assignment & Actions */}
              <div className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-4 space-y-3.5">
                <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
                  Assignment & Operational Routing
                </span>

                <div className="space-y-1">
                  <label className="text-[11px] text-stone-500 dark:text-stone-400 block font-medium">Assigned Staff Specialist</label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs text-white">
                      {selectedTicket.assignedStaff ? (
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{selectedTicket.assignedStaff.name || selectedTicket.assignedStaff.email}</span>
                          <span className="text-[10px] text-stone-400 dark:text-stone-500">{selectedTicket.assignedStaff.role.replace(/_/g, " ")}</span>
                        </div>
                      ) : (
                        <span className="text-amber-400 font-semibold italic">Unassigned</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Claim / Take Over / Handover / Transfer / Escalate Actions */}
                <div className="space-y-2 pt-1">
                  {!selectedTicket.assignedStaff ? (
                    <button
                      onClick={() => handleClaimTicket(selectedTicket.id)}
                      className="w-full py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-purple-900/30 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Claim Ticket (Assign to Me)</span>
                    </button>
                  ) : selectedTicket.assignedStaff.id !== currentUserId ? (
                    <button
                      onClick={() => setTakeOverConfirmOpen(true)}
                      className="w-full py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-300 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-purple-400" />
                      <span>Take Over Ticket</span>
                    </button>
                  ) : (
                    <div className="p-2 rounded-lg bg-emerald-950/30 border border-emerald-800/40 text-[11px] text-emerald-300 text-center font-medium">
                      Assigned to you
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setTransferModalOpen(true)}
                      className="py-2 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-200 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5 text-purple-400" />
                      <span>Transfer</span>
                    </button>

                    {hasPermission("support.ticket.escalate") && (
                      <button
                        onClick={openEscalateModal}
                        className="py-2 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-rose-300 border dark:border-[#272732] border-stone-200 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                        <span>Escalate</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Priority & Status Quick Controls */}
              <div className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-4 space-y-3.5">
                <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
                  Ticket Lifecycle
                </span>

                <div className="space-y-1">
                  <label className="text-[11px] text-stone-500 dark:text-stone-400 block font-medium">Priority Level</label>
                  <select
                    value={selectedTicket.priority}
                    onChange={(e) => handleUpdatePriority(selectedTicket.id, e.target.value)}
                    className="w-full px-3 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-900 dark:text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="LOW">Low</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent (Red Alert)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-stone-500 dark:text-stone-400 block font-medium">Status Workflow</label>
                  <select
                    value={selectedTicket.status}
                    onChange={(e) => handleUpdateStatus(selectedTicket.id, e.target.value)}
                    className="w-full px-3 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-900 dark:text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="WAITING_FOR_USER">Waiting on Student</option>
                    <option value="WAITING_FOR_SUPPORT">Waiting on Staff</option>
                    <option value="RESOLVED">Resolved (Purge in 5h)</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  {selectedTicket.status !== "RESOLVED" && selectedTicket.status !== "CLOSED" ? (
                    <button
                      onClick={() => handleUpdateStatus(selectedTicket.id, "RESOLVED")}
                      className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-emerald-900/30 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Resolved</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => handleUpdateStatus(selectedTicket.id, "WAITING_FOR_SUPPORT")}
                      className="w-full py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-amber-900/30 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reopen Ticket</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Support Timeline Panel */}
              <div className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-purple-400" />
                    <span>Support Timeline</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTimeline((prev) => !prev)}
                    className="text-xs text-stone-500 dark:text-stone-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <span>{showTimeline ? "Hide" : "Show"}</span>
                    {showTimeline ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {showTimeline && (
                  <div className="space-y-3 pt-2 border-t dark:border-[#272732] border-stone-200 max-h-72 overflow-y-auto pr-1">
                    {/* Ticket Created */}
                    <div className="flex gap-2.5 text-xs">
                      <div className="w-2 h-2 rounded-full bg-blue-400 mt-1.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-stone-800 dark:text-stone-200">Ticket Created</div>
                        <div className="text-[11px] text-stone-500 dark:text-stone-400">
                          Opened by {selectedTicket.user?.name || selectedTicket.user?.email || "Student"}
                        </div>
                        <div className="text-[10px] text-stone-400 dark:text-stone-500 font-mono mt-0.5">
                          {new Date(selectedTicket.createdAt).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {/* Messages & Notes */}
                    {selectedTicket.messages?.map((m: any) => {
                      const isNote = m.isInternalNote;
                      const isStaff = m.senderRole === "STAFF";
                      return (
                        <div key={m.id} className="flex gap-2.5 text-xs">
                          <div
                            className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                              isNote ? "bg-amber-400" : isStaff ? "bg-purple-400" : "bg-zinc-400"
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                              <span>{isNote ? "Internal Staff Note" : isStaff ? "Staff Reply" : "Student Message"}</span>
                              {isNote && (
                                <span className="text-[9px] px-1 rounded bg-amber-500/20 text-amber-300 font-mono">
                                  NOTE
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-2">
                              {m.content || "(Attachment only)"}
                            </div>
                            <div className="text-[10px] text-stone-400 dark:text-stone-500 font-mono mt-0.5">
                              By {m.sender?.name || m.sender?.email || "Unknown"} • {new Date(m.createdAt).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
                </>
              ) : (
                <div className="text-center text-xs text-stone-400 dark:text-stone-500 py-12">
                  Select a ticket to view metadata and controls.
                </div>
              )}
            </div>
          )}
        </>
      )}
      </div>

      {/* MODAL: TAKE OVER CONFIRMATION */}
      <ConfirmDialog
        isOpen={takeOverConfirmOpen}
        onClose={() => setTakeOverConfirmOpen(false)}
        onConfirm={handleConfirmTakeOver}
        title="Take Over Support Ticket"
        description={`This ticket is currently assigned to ${
          selectedTicket?.assignedStaff?.name || selectedTicket?.assignedStaff?.email || "another staff member"
        }. Are you sure you want to take over ownership and assign it to yourself?`}
        confirmLabel="Take Over Ticket"
        isDestructive={false}
      />

      {/* MODAL: TRANSFER TICKET */}
      {transferModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b dark:border-[#272732] border-stone-200">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <ArrowRight className="w-4 h-4 text-cyan-400" />
                Transfer Support Ticket
              </h2>
              <button onClick={() => setTransferModalOpen(false)} className="text-stone-400 dark:text-stone-500 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleExecuteTransfer} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                  Select Target Staff Member
                </label>
                <select
                  required
                  value={transferStaffId}
                  onChange={(e) => setTransferStaffId(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-white text-xs focus:outline-none focus:border-cyan-500"
                >
                  <option value="">Choose a staff specialist...</option>
                  {staffMembers.map((sm) => (
                    <option key={sm.id} value={sm.id}>
                      {sm.name || sm.email} ({sm.role.replace(/_/g, " ")}) — {sm.activeTicketsCount || 0} active tickets
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                  Handoff Note (Recorded as Internal Note)
                </label>
                <textarea
                  rows={3}
                  value={transferHandoffNote}
                  onChange={(e) => setTransferHandoffNote(e.target.value)}
                  placeholder="Explain why you are transferring this ticket and what steps are needed..."
                  className="w-full p-2.5 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-white text-xs focus:outline-none focus:border-cyan-500 resize-none placeholder-zinc-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferring || !transferStaffId}
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-lg shadow-cyan-900/30 flex items-center gap-1.5"
                >
                  {transferring && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Transfer Ticket</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SIMPLIFIED ESCALATION WORKFLOW (Part 3 RC Correction) */}
      {escalateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b dark:border-[#272732] border-stone-200">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-500/10 text-rose-400">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">
                    Escalate Ticket #{selectedTicketId ? selectedTicketId.slice(-6).toUpperCase() : ""}
                  </h2>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Route this ticket to the appropriate specialist operations desk.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEscalateModalOpen(false)}
                className="text-stone-400 dark:text-stone-500 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* (A) What does this ticket need help with? */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-stone-800 dark:text-stone-200">
                (A) What does this ticket need help with? *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ESCALATION_CATEGORIES.map((cat) => {
                  const isSelected = escalateCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setEscalateCategory(cat.id)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? "bg-purple-950/60 border-purple-500 text-white shadow-md shadow-purple-950/30 ring-1 ring-purple-500/40"
                          : "dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:border-[#272732] hover:border-stone-300"
                      }`}
                    >
                      <div className="font-semibold text-xs text-stone-900 dark:text-stone-100 flex items-center justify-between">
                        <span>{cat.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-purple-400" />}
                      </div>
                      <div className="text-[10px] text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 leading-relaxed">
                        {cat.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* (B) Why are you escalating? */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-800 dark:text-stone-200">
                (B) Why are you escalating? *
              </label>
              <textarea
                required
                rows={3}
                value={escalateReason}
                onChange={(e) => setEscalateReason(e.target.value)}
                placeholder="Short note explaining why this ticket requires specialist handling and what specific outcome is needed..."
                className="w-full p-3 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-white text-xs focus:outline-none focus:border-purple-500 resize-none placeholder-zinc-600 leading-relaxed"
              />
            </div>

            {/* OPTIONAL: ADVANCED ROUTING (Only for Staff with Management Capabilities) */}
            {(hasPermission("support.ticket.assign_agent") || hasPermission("support.ticket.assign_team") || hasPermission("staff.members.view")) && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdvancedRouting(!showAdvancedRouting)}
                  className="text-[11px] text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 flex items-center gap-1.5 font-medium cursor-pointer"
                >
                  <ChevronRight
                    className={`w-3.5 h-3.5 transition-transform ${
                      showAdvancedRouting ? "rotate-90" : ""
                    }`}
                  />
                  <span>Advanced routing options (Optional)</span>
                </button>

                {showAdvancedRouting && (
                  <div className="mt-2.5 p-3.5 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
                          Priority Adjustment
                        </label>
                        <select
                          value={escalatePriority}
                          onChange={(e) => setEscalatePriority(e.target.value)}
                          className="w-full px-2.5 py-1.5 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-white text-xs focus:outline-none focus:border-purple-500"
                        >
                          <option value="NORMAL">Normal Priority</option>
                          <option value="HIGH">High Priority</option>
                          <option value="URGENT">Urgent / Outage</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
                          Target Specialist Assignee
                        </label>
                        <select
                          value={escalateStaffId}
                          onChange={(e) => setEscalateStaffId(e.target.value)}
                          className="w-full px-2.5 py-1.5 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg text-white text-xs focus:outline-none focus:border-purple-500"
                        >
                          <option value="">Unassigned Specialist Pool</option>
                          {staffMembers
                            .filter((sm) => {
                              const currentCat = ESCALATION_CATEGORIES.find((c) => c.id === escalateCategory);
                              return (
                                sm.role === "SUPER_ADMIN" ||
                                sm.role === "FOUNDER" ||
                                (currentCat && sm.permissions?.includes(currentCat.requiredCapability))
                              );
                            })
                            .map((sm) => (
                              <option key={sm.id} value={sm.id}>
                                {sm.name || sm.email} ({sm.role.replace(/_/g, " ")})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* (C) Action Buttons */}
            <div className="flex items-center justify-between pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setEscalateModalOpen(false)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={escalating || !escalateReason.trim()}
                onClick={() => handleExecuteEscalate()}
                className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-lg shadow-purple-900/40 flex items-center gap-2 cursor-pointer"
              >
                {escalating && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Escalate Ticket</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: STUDENT 360° DRAWER */}
      {student360Open && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex justify-end animate-fade-in"
          onClick={() => setStudent360Open(false)}
        >
          <div
            className="w-full max-w-xl dark:bg-[#181824] bg-stone-50 border-l dark:border-[#272732] border-stone-200 h-full p-6 overflow-y-auto space-y-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b dark:border-[#272732] border-stone-200">
              <div className="flex items-center gap-2">
                <LifeBuoy className="w-5 h-5 text-violet-400" />
                <div>
                  <h2 className="text-base font-bold text-white">Student Context</h2>
                  <p className="text-[10px] text-stone-500 dark:text-stone-400">Context-isolated ticket student view</p>
                </div>
              </div>
              <button
                onClick={() => setStudent360Open(false)}
                className="p-1 text-stone-500 dark:text-stone-400 hover:text-white rounded-lg hover:dark:bg-[#181824] hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {student360Loading ? (
              <div className="py-20 text-center text-stone-400 dark:text-stone-500 text-xs flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                <span>Loading ticket student context...</span>
              </div>
            ) : !studentContextData || !studentContextData.student ? (
              <div className="py-20 text-center text-stone-400 dark:text-stone-500 text-xs">
                Unable to load student context for this ticket.
              </div>
            ) : (
              <div className="space-y-6 text-xs">
                {/* 1. Account & Identity Section */}
                <div className="p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-3">
                  <div className="font-bold text-stone-800 dark:text-stone-200 text-xs flex items-center gap-2">
                    <User className="w-4 h-4 text-purple-400" />
                    <span>Account & Identity</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Name</span>
                      <span className="font-semibold text-stone-800 dark:text-stone-200">
                        {studentContextData.capabilities?.identity
                          ? studentContextData.student.name || "—"
                          : "Restricted by policy"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Email</span>
                      <span className="font-mono text-stone-700 dark:text-stone-300">
                        {studentContextData.capabilities?.identity
                          ? studentContextData.student.email || "—"
                          : "Restricted by policy"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Account Status</span>
                      <span className="font-semibold text-emerald-400">
                        {studentContextData.capabilities?.accountStatus
                          ? studentContextData.student.status || "—"
                          : "Restricted by policy"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Registered</span>
                      <span className="text-stone-500 dark:text-stone-400">
                        {studentContextData.capabilities?.identity && studentContextData.student.createdAt
                          ? new Date(studentContextData.student.createdAt).toLocaleDateString()
                          : "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Regional Context */}
                <div className="p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-3">
                  <div className="font-bold text-stone-800 dark:text-stone-200 text-xs flex items-center gap-2">
                    <Globe className="w-4 h-4 text-cyan-400" />
                    <span>Regional Context</span>
                  </div>
                  <div className="pt-1">
                    <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Configured Pricing Region</span>
                    <span className="font-semibold text-cyan-300 uppercase">
                      {studentContextData.capabilities?.region
                        ? studentContextData.student.pricingRegion || "Default (US)"
                        : "Restricted by policy"}
                    </span>
                  </div>
                </div>

                {/* 3. Membership Summary */}
                <div className="p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-3">
                  <div className="font-bold text-stone-800 dark:text-stone-200 text-xs flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                    <span>Membership Summary</span>
                  </div>
                  {!studentContextData.capabilities?.membership ? (
                    <div className="text-stone-400 dark:text-stone-500 text-xs py-1">Restricted by policy.</div>
                  ) : !studentContextData.student.membership ? (
                    <div className="text-stone-400 dark:text-stone-500 text-xs py-1">No active membership tier (Free Tier).</div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Tier</span>
                        <span className="font-semibold text-stone-800 dark:text-stone-200">
                          {studentContextData.student.membership.tierName || "Free Tier"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Status</span>
                        <span className="font-semibold text-emerald-400">
                          {studentContextData.student.membership.status}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Offer Title</span>
                        <span className="text-stone-700 dark:text-stone-300">
                          {studentContextData.student.membership.offerTitle || "Standard"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Expires</span>
                        <span className="text-stone-700 dark:text-stone-300">
                          {studentContextData.student.membership.isUnlimited
                            ? "Lifetime (Unlimited)"
                            : studentContextData.student.membership.expiresAt
                            ? new Date(studentContextData.student.membership.expiresAt).toLocaleDateString()
                            : "—"}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 4. Learning & Courses Summary */}
                <div className="p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-3">
                  <div className="font-bold text-stone-800 dark:text-stone-200 text-xs flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-emerald-400" />
                    <span>
                      Learning & Enrollments (
                      {studentContextData.student.enrollments?.length || 0})
                    </span>
                  </div>
                  {!studentContextData.capabilities?.enrollments ? (
                    <div className="text-stone-400 dark:text-stone-500 text-xs py-1">Restricted by policy.</div>
                  ) : studentContextData.student.enrollments?.length === 0 ? (
                    <div className="text-stone-400 dark:text-stone-500 text-xs py-2">No active enrollments.</div>
                  ) : (
                    <div className="divide-y dark:divide-[#272732] divide-stone-200 max-h-48 overflow-y-auto">
                      {studentContextData.student.enrollments.map((en: any) => (
                        <div key={en.id} className="py-2 flex items-center justify-between gap-2">
                          <span className="font-medium text-stone-800 dark:text-stone-200 truncate">{en.courseTitle || "Course"}</span>
                          <span className="font-mono text-stone-500 dark:text-stone-400 shrink-0 text-[11px]">{en.completedLectures || 0} lectures</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5. Purchase & Order Summary */}
                <div className="p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-3">
                  <div className="font-bold text-stone-800 dark:text-stone-200 text-xs flex items-center gap-2">
                    <Clock className="w-4 h-4 text-sky-400" />
                    <span>
                      Recent Purchases & Orders (
                      {studentContextData.student.purchaseSummary?.length || 0})
                    </span>
                  </div>
                  {!studentContextData.capabilities?.purchaseSummary ? (
                    <div className="text-stone-400 dark:text-stone-500 text-xs py-1">Restricted by policy.</div>
                  ) : studentContextData.student.purchaseSummary?.length === 0 ? (
                    <div className="text-stone-400 dark:text-stone-500 text-xs py-2">No purchases recorded.</div>
                  ) : (
                    <div className="divide-y dark:divide-[#272732] divide-stone-200 max-h-48 overflow-y-auto">
                      {studentContextData.student.purchaseSummary.map((p: any) => (
                        <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-medium text-stone-800 dark:text-stone-200 block">{p.amountFormatted}</span>
                            <span className="text-[10px] text-stone-400 dark:text-stone-500">{new Date(p.createdAt).toLocaleDateString()}</span>
                          </div>
                          <span className="text-[10px] text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                            {p.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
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
            className="relative max-w-4xl max-h-[90vh] dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 border-b dark:border-[#272732] border-stone-200 flex items-center justify-between">
              <span className="text-xs font-mono text-stone-700 dark:text-stone-300 truncate">{enlargedImage.title}</span>
              <button
                onClick={() => setEnlargedImage(null)}
                className="p-1 text-stone-500 dark:text-stone-400 hover:text-white rounded-lg hover:dark:bg-[#181824] hover:bg-stone-100 transition-colors"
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

      {/* SLA Policy Configuration Modal */}
      <SlaPolicyModal
        isOpen={slaModalOpen}
        onClose={() => setSlaModalOpen(false)}
        onSaved={fetchTickets}
      />

      {/* Team Archival Modal */}
      <TeamArchiveModal
        isOpen={Boolean(teamToArchive)}
        onClose={() => setTeamToArchive(null)}
        team={teamToArchive}
        otherTeams={teams}
        onArchived={fetchTickets}
      />
    </div>
  );
}
