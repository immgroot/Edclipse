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

const SAVED_VIEWS = [
  { id: "ALL", label: "All Tickets" },
  { id: "UNASSIGNED", label: "Unassigned" },
  { id: "ME", label: "Assigned to Me" },
  { id: "URGENT_HIGH", label: "Urgent & High" },
  { id: "WAITING_FOR_SUPPORT", label: "Waiting on Staff" },
  { id: "WAITING_FOR_USER", label: "Waiting on Student" },
  { id: "RESOLVED_CLOSED", label: "Resolved / Closed" },
  { id: "ESCALATED", label: "Escalated" },
];

const ESCALATION_CATEGORIES = [
  {
    id: "REGION_PRICING",
    label: "Region Change / Currency Mismatch",
    description: "Requires capability to verify residency and safely change regional currency without FX loss.",
    requiredCapability: "account.region.change",
  },
  {
    id: "WALLET_ADJUST",
    label: "Wallet Top-Up / Balance Correction",
    description: "Requires ledger adjustment and wallet balance mutation capability.",
    requiredCapability: "wallet.adjust",
  },
  {
    id: "OFFLINE_PAYMENT",
    label: "Offline Payment Verification / Invoices",
    description: "Requires permission to audit bank receipts and approve offline transactions.",
    requiredCapability: "payments.verify",
  },
  {
    id: "SUBSCRIPTION_GRANT",
    label: "Subscription / Tier Grant",
    description: "Requires authority to grant, extend, or modify membership tiers.",
    requiredCapability: "subscriptions.manage",
  },
  {
    id: "SECURITY_SUSPENSION",
    label: "Account Suspension / Security Lock",
    description: "Requires elevated authority to suspend, lock, or release student accounts.",
    requiredCapability: "users.suspend",
  },
  {
    id: "SESSION_EVICTION",
    label: "Device / Session Eviction",
    description: "Requires security capability to inspect and terminate compromised sessions.",
    requiredCapability: "security.manage",
  },
  {
    id: "VIDEO_CDN",
    label: "Video Delivery / Bunny CDN",
    description: "Requires permission to manage video stream tokens and DRM CDN delivery.",
    requiredCapability: "courses.manage",
  },
  {
    id: "CURRICULUM_CONTENT",
    label: "Curriculum / Course Content",
    description: "Requires curriculum capability to modify lectures, tracks, or syllabus materials.",
    requiredCapability: "courses.manage",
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
  CLOSED: { label: "Closed", badgeClass: "bg-zinc-800 text-zinc-400 border-zinc-700" },
};

const PRIORITY_CONFIGS: Record<string, { label: string; badgeClass: string }> = {
  URGENT: { label: "Urgent", badgeClass: "bg-red-500/20 text-red-300 border-red-500/40" },
  HIGH: { label: "High", badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  NORMAL: { label: "Normal", badgeClass: "bg-zinc-800 text-zinc-300 border-zinc-700" },
  LOW: { label: "Low", badgeClass: "bg-zinc-900 text-zinc-500 border-zinc-800" },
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
  const { hasPermission } = useAdminPermissions();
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
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [assignedFilter, setAssignedFilter] = useState("ALL");
  const [savedView, setSavedView] = useState("ALL");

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
  const [student360Data, setStudent360Data] = useState<any | null>(null);
  const [showTimeline, setShowTimeline] = useState(false);

  // Modals & Panels
  const [queueCollapsed, setQueueCollapsed] = useState(false);
  const [detailsCollapsed, setDetailsCollapsed] = useState(false);
  const [teams, setTeams] = useState<any[]>([]);
  const [slaModalOpen, setSlaModalOpen] = useState(false);
  const [teamToArchive, setTeamToArchive] = useState<any | null>(null);

  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [handoverStaffId, setHandoverStaffId] = useState("");
  const [handoverSummary, setHandoverSummary] = useState("");
  const [handovering, setHandovering] = useState(false);

  const [takeOverConfirmOpen, setTakeOverConfirmOpen] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferStaffId, setTransferStaffId] = useState("");
  const [transferHandoffNote, setTransferHandoffNote] = useState("");
  const [transferring, setTransferring] = useState(false);

  const [escalateModalOpen, setEscalateModalOpen] = useState(false);
  const [escalateStaffId, setEscalateStaffId] = useState("");
  const [escalateReason, setEscalateReason] = useState("");
  const [escalateCategory, setEscalateCategory] = useState("REGION_PRICING");
  const [escalateRequiredCapability, setEscalateRequiredCapability] = useState("account.region.change");
  const [escalatePriority, setEscalatePriority] = useState("NORMAL");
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
  }, [statusFilter, priorityFilter, assignedFilter]);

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
  }, [selectedTicketId, statusFilter, priorityFilter, assignedFilter, searchQuery]);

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

  const handleExecuteEscalate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId || !escalateReason.trim()) return;
    setEscalateing(true);
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selectedTicketId,
          action: "ESCALATE",
          escalateToStaffId: escalateStaffId || undefined,
          escalationReason: escalateReason,
          escalationCategory: escalateCategory || undefined,
          requiredCapability: escalateRequiredCapability || undefined,
          priority: escalatePriority,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to escalate ticket");
      setEscalateModalOpen(false);
      setEscalateStaffId("");
      setEscalateReason("");
      setEscalateCategory("");
      setEscalateRequiredCapability("");
      setSuccessMsg("Ticket escalated to specialist with internal handoff note.");
      fetchTickets();
      fetchThread(selectedTicketId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEscalateing(false);
    }
  };

  const handleExecuteHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId || !handoverSummary.trim()) return;
    setHandovering(true);
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selectedTicketId,
          action: "HANDOVER",
          handoverSummary: handoverSummary.trim(),
          handoverTargetStaffId: handoverStaffId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to handover ticket");
      setHandoverModalOpen(false);
      setHandoverStaffId("");
      setHandoverSummary("");
      setSuccessMsg("Shift handover recorded and ticket handed over.");
      fetchTickets();
      fetchThread(selectedTicketId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setHandovering(false);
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
    setEscalateRequiredCapability(defaultCat.requiredCapability);
    setEscalatePriority(selectedTicket.priority || "NORMAL");
    setEscalateReason("");
    setEscalateStaffId("");
    setEscalateModalOpen(true);
  };

  const handleSelectSavedView = (viewId: string) => {
    setSavedView(viewId);
    if (viewId === "ALL") {
      setStatusFilter("ALL");
      setPriorityFilter("ALL");
      setAssignedFilter("ALL");
    } else if (viewId === "UNASSIGNED") {
      setStatusFilter("ALL");
      setPriorityFilter("ALL");
      setAssignedFilter("UNASSIGNED");
    } else if (viewId === "ME") {
      setStatusFilter("ALL");
      setPriorityFilter("ALL");
      setAssignedFilter("ME");
    } else if (viewId === "URGENT_HIGH") {
      setStatusFilter("ALL");
      setPriorityFilter("URGENT_HIGH");
      setAssignedFilter("ALL");
    } else if (viewId === "WAITING_FOR_SUPPORT") {
      setStatusFilter("WAITING_FOR_SUPPORT");
      setPriorityFilter("ALL");
      setAssignedFilter("ALL");
    } else if (viewId === "WAITING_FOR_USER") {
      setStatusFilter("WAITING_FOR_USER");
      setPriorityFilter("ALL");
      setAssignedFilter("ALL");
    } else if (viewId === "RESOLVED_CLOSED") {
      setStatusFilter("RESOLVED_CLOSED");
      setPriorityFilter("ALL");
      setAssignedFilter("ALL");
    } else if (viewId === "ESCALATED") {
      setStatusFilter("ALL");
      setPriorityFilter("ALL");
      setAssignedFilter("ALL");
    }
  };

  const openStudent360 = async (userId: string) => {
    setStudent360Open(true);
    setStudent360Loading(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`);
      const data = await res.json();
      if (res.ok && data.user) {
        setStudent360Data(data.user);
      }
    } catch (err) {
      console.error("Failed to load Student 360 profile:", err);
    } finally {
      setStudent360Loading(false);
    }
  };

  const displayedTickets = tickets.filter((t) => {
    if (savedView === "ESCALATED") {
      return (
        t.priority === "URGENT" ||
        t.lastMessage?.isInternalNote ||
        t.category === "ACCOUNT_REGION" ||
        t.category === "WALLET"
      );
    }
    return true;
  });

  const activeSelected = tickets.find((t) => t.id === selectedTicketId) || selectedTicket;

  return (
    <div className="flex flex-col h-[calc(100vh-80px)] overflow-hidden bg-zinc-950 text-white">
      {/* Top Bar Notifications */}
      {error && (
        <div className="px-4 py-2.5 bg-red-950/80 border-b border-red-800/80 text-xs text-red-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-zinc-400 hover:text-white">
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
          <button onClick={() => setSuccessMsg(null)} className="text-zinc-400 hover:text-white">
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
          } flex-col border-r border-zinc-800 bg-zinc-950 overflow-hidden transition-all duration-200`}
        >
          {queueCollapsed ? (
            <div className="h-full flex flex-col items-center py-4 justify-between bg-zinc-950">
              <div className="flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => setQueueCollapsed(false)}
                  title="Expand Ticket Queue"
                  className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg cursor-pointer"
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
                className="p-2 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              {/* Queue Header & Search */}
              <div className="p-3.5 border-b border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h1 className="text-sm font-bold text-white flex items-center gap-2">
                    <LifeBuoy className="w-4 h-4 text-purple-400" />
                    Support Queue
                  </h1>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-zinc-500 font-mono">
                      {tickets.length} ticket{tickets.length !== 1 ? "s" : ""}
                    </span>
                    <button
                      onClick={fetchTickets}
                      className="p-1 text-zinc-400 hover:text-white rounded hover:bg-zinc-800 transition-colors"
                      title="Refresh"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueueCollapsed(true)}
                      className="hidden md:flex p-1 text-zinc-500 hover:text-zinc-300 rounded hover:bg-zinc-800 transition-colors"
                      title="Collapse Queue"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, subject, student..."
                className="w-full pl-8 pr-7 py-1.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-2 text-zinc-500 hover:text-zinc-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 8 Saved Views Filter Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] no-scrollbar">
              {SAVED_VIEWS.map((v) => (
                <button
                  key={v.id}
                  onClick={() => handleSelectSavedView(v.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-colors ${
                    savedView === v.id
                      ? "bg-purple-600 text-white font-semibold shadow-xs"
                      : "bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {/* Dropdown Filters */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <select
                value={assignedFilter}
                onChange={(e) => {
                  setAssignedFilter(e.target.value);
                  setSavedView("CUSTOM");
                }}
                className="px-2 py-1 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-300 text-[11px] focus:outline-none focus:border-purple-500"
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
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setSavedView("CUSTOM");
                }}
                className="px-2 py-1 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-300 text-[11px] focus:outline-none focus:border-purple-500"
              >
                <option value="ALL">All Priorities</option>
                <option value="URGENT">Urgent</option>
                <option value="HIGH">High</option>
                <option value="NORMAL">Normal</option>
                <option value="LOW">Low</option>
              </select>
            </div>
          </div>

          {/* Ticket List Cards */}
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/60">
            {loading ? (
              <div className="p-8 text-center text-zinc-500 text-xs flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                <span>Loading tickets...</span>
              </div>
            ) : displayedTickets.length === 0 ? (
              <div className="p-8 text-center text-zinc-500 text-xs">
                No tickets match the current queue filters.
              </div>
            ) : (
              displayedTickets.map((t) => {
                const isSelected = t.id === selectedTicketId;
                const isUrgent = t.priority === "URGENT";
                const statusCfg = STATUS_CONFIGS[t.status] || { label: t.status, badgeClass: "bg-zinc-800 text-zinc-400" };
                const isAssignedToMe = t.assignedTo?.id === currentUserId;
                const humanRef = t.reference || `#${t.id.slice(-6).toUpperCase()}`;

                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`p-3.5 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-purple-950/40 border-l-4 border-l-purple-500"
                        : "hover:bg-zinc-900/60"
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
                        <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-mono text-zinc-300 shrink-0">
                          {humanRef}
                        </span>
                        <span className="font-semibold text-xs text-white truncate">
                          {t.user.name || "Student"}
                        </span>
                      </div>
                      <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                        {new Date(t.updatedAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    <div className="text-xs text-zinc-300 font-medium line-clamp-1 mt-1">
                      {t.subject}
                    </div>

                    {t.lastMessage && (
                      <div className="text-[11px] text-zinc-500 line-clamp-1 mt-1 flex items-center gap-1">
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
                            : PRIORITY_CONFIGS[t.priority]?.badgeClass || "bg-zinc-800 text-zinc-400"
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
                              : "bg-zinc-900 text-zinc-400 border-zinc-800"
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
          <div className="flex-1 flex flex-col overflow-y-auto bg-zinc-950 p-6 lg:p-8 space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2.5">
                  <LifeBuoy className="w-6 h-6 text-purple-400" />
                  Support Operations 2.0 Command Center
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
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
                  className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-xs font-medium text-zinc-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh Queue</span>
                </button>
              </div>
            </div>

            {/* 4 KPI Metric Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/80">
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                  <span>Total Active</span>
                  <MessageSquare className="w-4 h-4 text-purple-400" />
                </div>
                <div className="text-2xl font-bold text-white font-mono">
                  {tickets.filter((t) => !["RESOLVED", "CLOSED"].includes(t.status)).length}
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">In progress & waiting</div>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/80">
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                  <span>Waiting on Staff</span>
                  <Clock className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-2xl font-bold text-amber-400 font-mono">
                  {tickets.filter((t) => t.status === "WAITING_FOR_SUPPORT" || t.isUnread).length}
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">Needs attention</div>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/80">
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                  <span>Escalated & High SLA</span>
                  <ShieldAlert className="w-4 h-4 text-red-400" />
                </div>
                <div className="text-2xl font-bold text-red-400 font-mono">
                  {tickets.filter((t) => t.priority === "URGENT" || t.priority === "HIGH" || t.slaBreached).length}
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">Specialist handling</div>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800/80">
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                  <span>Unassigned</span>
                  <UserPlus className="w-4 h-4 text-cyan-400" />
                </div>
                <div className="text-2xl font-bold text-cyan-400 font-mono">
                  {tickets.filter((t) => !t.assignedTo).length}
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">Ready to claim</div>
              </div>
            </div>

            {/* Fast Triage Action Strip */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-950/30 via-zinc-900/40 to-zinc-900/60 border border-purple-800/30 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-white">Fast Queue Triage</div>
                <div className="text-[11px] text-zinc-400">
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
                      handleSelectSavedView("UNASSIGNED");
                    }
                  }}
                  className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-purple-900/30 transition-colors cursor-pointer"
                >
                  Triage First Unassigned Ticket ↗
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSavedView("ME")}
                  className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                >
                  My Inquiries ({tickets.filter((t) => t.assignedTo?.id === currentUserId).length})
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSavedView("URGENT_HIGH")}
                  className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                >
                  Urgent & High SLA
                </button>
              </div>
            </div>

            {/* Dual Grid: Teams & Active Roster */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Teams Card */}
              <div className="p-5 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-zinc-200 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-purple-400" />
                    <span>Operational Support Teams</span>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono">Routing Only (Zero Security Perms)</span>
                </div>
                {teams.length === 0 ? (
                  <div className="text-zinc-500 text-xs py-4 text-center">No operational teams configured yet.</div>
                ) : (
                  <div className="divide-y divide-zinc-800/60 max-h-56 overflow-y-auto">
                    {teams.map((tm: any) => (
                      <div key={tm.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
                            <span>{tm.name}</span>
                            <span className="text-[10px] text-zinc-500 font-mono">({tm.code})</span>
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[10px] text-zinc-500">Routing:</span>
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
                              className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700/60 text-purple-300 font-mono text-[10px] focus:outline-none"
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
                            className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 rounded text-[10px] text-zinc-300 font-mono transition-colors"
                          >
                            Filter Queue
                          </button>
                          <button
                            type="button"
                            onClick={() => setTeamToArchive(tm)}
                            className="p-1 hover:bg-red-500/20 text-zinc-500 hover:text-red-400 rounded transition-colors"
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
              <div className="p-5 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-zinc-200 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-400" />
                    <span>Active Support Agents</span>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono">{staffMembers.length} active</span>
                </div>
                <div className="divide-y divide-zinc-800/60 max-h-56 overflow-y-auto">
                  {staffMembers.map((sm) => (
                    <div key={sm.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-200 truncate">{sm.name || sm.email}</div>
                        <div className="text-[10px] text-zinc-500 truncate">{sm.role.replace(/_/g, " ")}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-mono text-zinc-400">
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
              } flex-1 flex-col min-w-0 border-r border-zinc-800 bg-zinc-900/40 overflow-hidden`}
            >
              {selectedTicket ? (
                <>
                  {/* Thread Header */}
                  <div className="p-3.5 border-b border-zinc-800 bg-zinc-950/80 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    onClick={() => setMobileView("QUEUE")}
                    className="md:hidden p-1 text-zinc-400 hover:text-white"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-bold text-white truncate max-w-md">
                        {selectedTicket.subject}
                      </h2>
                      {(() => {
                        const humanRef = selectedTicket.reference || `#${selectedTicket.id.slice(-6).toUpperCase()}`;
                        const isCopied = copiedRef === humanRef;
                        return (
                          <button
                            onClick={() => copyTicketReference(humanRef)}
                            className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[10px] font-mono text-zinc-400 hover:text-zinc-200 flex items-center gap-1.5 transition-colors"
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

                    <div className="flex items-center gap-2 text-xs text-zinc-400 mt-0.5 flex-wrap">
                      <span>{selectedTicket.user?.name || selectedTicket.user?.email}</span>
                      <span>•</span>
                      <span className="text-zinc-500">{CATEGORY_LABELS[selectedTicket.category] || selectedTicket.category}</span>
                      <span>•</span>
                      <span className="text-zinc-500">{new Date(selectedTicket.createdAt).toLocaleDateString()}</span>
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
                    className="lg:hidden px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-semibold"
                  >
                    Context
                  </button>

                  {/* Desktop Details Panel Collapse Toggle */}
                  <button
                    type="button"
                    onClick={() => setDetailsCollapsed(!detailsCollapsed)}
                    className="hidden lg:flex items-center gap-1 px-2 py-1 text-xs text-zinc-400 hover:text-white bg-zinc-900 border border-zinc-800 rounded-lg transition-colors cursor-pointer"
                    title={detailsCollapsed ? "Expand Details Panel" : "Collapse Details Panel"}
                  >
                    {detailsCollapsed ? <ChevronLeft className="w-3.5 h-3.5 text-purple-400" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    <span className="text-[10px] font-medium">{detailsCollapsed ? "Details" : "Hide"}</span>
                  </button>
                </div>
              </div>

              {/* Handover Notice Strip */}
              {activeSelected?.handoverSummary && (
                <div className="px-4 py-2 bg-cyan-950/40 border-b border-cyan-800/50 flex items-center justify-between gap-3 text-xs text-cyan-200 shrink-0">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>
                      <strong>Shift Handover Note:</strong> {activeSelected.handoverSummary}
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
                  {hasPermission("student.region.manage") ? (
                    <a
                      href={`/admin/users/${selectedTicket.user?.id}?tab=region-pricing`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white font-medium text-xs rounded-lg transition-colors shrink-0"
                    >
                      Manage Region ↗
                    </a>
                  ) : (
                    <span className="px-2 py-0.5 bg-zinc-800 text-zinc-400 font-mono text-[10px] rounded border border-zinc-700 shrink-0">
                      Region Edit Restricted
                    </span>
                  )}
                </div>
              )}

              {/* Messages History List */}
              <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
                {loadingThread ? (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-500 gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                    <span>Loading conversation history...</span>
                  </div>
                ) : selectedTicket.messages?.length === 0 ? (
                  <div className="text-center text-xs text-zinc-500 py-12">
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
                          className="my-3 p-3.5 rounded-xl bg-amber-950/25 border-2 border-amber-600/50 text-xs shadow-md"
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
                          <p className="whitespace-pre-wrap text-amber-100 font-sans leading-relaxed">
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
                            <User className="w-3.5 h-3.5 text-zinc-400" />
                          )}
                          <span className="text-[11px] font-semibold text-zinc-300">
                            {isStaff ? m.sender?.name || "Staff Specialist" : selectedTicket.user?.name || "Student"}
                          </span>
                          {isStaff && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 font-semibold">
                              STAFF
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-500">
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
                              : "bg-zinc-800 border border-zinc-700/80 text-zinc-200 rounded-bl-xs"
                          }`}
                        >
                          {m.content && <p className="whitespace-pre-wrap">{m.content}</p>}

                          {/* Image Attachments */}
                          {m.attachments && m.attachments.length > 0 && (
                            <div className={`${m.content ? "mt-2.5" : ""} space-y-2`}>
                              {m.attachments.map((att: any) => (
                                <div
                                  key={att.id}
                                  className="overflow-hidden rounded-xl border border-zinc-700/60 bg-zinc-950/80 shadow-md max-w-sm"
                                >
                                  {att.isPurged ? (
                                    <div className="p-2.5 text-[11px] text-zinc-400 italic flex items-center gap-2 bg-zinc-900/90">
                                      <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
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
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Pending Attachment Chips */}
              {pendingAttachments.length > 0 && (
                <div className="px-4 py-2 bg-zinc-900/90 border-t border-zinc-800 flex flex-wrap gap-2 shrink-0">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-xs text-zinc-200"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                      <span className="font-mono text-[11px] truncate max-w-[160px]">{att.originalName}</span>
                      <button
                        type="button"
                        onClick={() => handleRemovePendingAttachment(att.id)}
                        className="text-zinc-400 hover:text-rose-400 cursor-pointer ml-1"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Bottom Reply Composer */}
              <div className="p-3.5 border-t border-zinc-800 bg-zinc-950 shrink-0 space-y-2.5">
                {/* Segmented Mode Selector: Public Reply vs Internal Note */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-0.5 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setReplyMode("PUBLIC")}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        replyMode === "PUBLIC"
                          ? "bg-purple-600 text-white shadow-sm shadow-purple-900/30"
                          : "text-zinc-400 hover:text-zinc-200"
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
                          : "text-zinc-400 hover:text-amber-400"
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Internal Note</span>
                    </button>
                  </div>

                  {/* Status On Send Dropdown */}
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-zinc-500 text-[11px] hidden sm:inline">On Send:</span>
                    <select
                      value={nextStatusOnSend}
                      onChange={(e) => setNextStatusOnSend(e.target.value)}
                      className="px-2.5 py-1 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-300 focus:outline-none focus:border-purple-500"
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
                    className="p-2.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-zinc-800 rounded-xl transition-colors cursor-pointer shrink-0 disabled:opacity-50"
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
                    className={`flex-1 p-2.5 bg-zinc-900 border rounded-xl text-white text-xs focus:outline-none focus:ring-1 resize-none placeholder-zinc-500 ${
                      replyMode === "INTERNAL"
                        ? "border-amber-800/60 focus:border-amber-500 focus:ring-amber-500 bg-amber-950/10"
                        : "border-zinc-800 focus:border-purple-500 focus:ring-purple-500"
                    }`}
                  />

                  <button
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
                  </button>
                </form>
              </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-zinc-500 gap-2">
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
                } w-full lg:w-80 xl:w-[24%] min-w-[280px] max-w-[380px] flex-col bg-zinc-950 shrink-0 overflow-y-auto p-4 space-y-5 border-l border-zinc-800/80 transition-all duration-200`}
              >
                {selectedTicket ? (
                  <>
              {/* Mobile Back to Thread */}
              <button
                onClick={() => setMobileView("THREAD")}
                className="lg:hidden flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white pb-2 border-b border-zinc-800"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back to Conversation</span>
              </button>

              {/* Student Summary Card */}
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                    Student Details
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openStudent360(selectedTicket.user?.id)}
                      className="text-[11px] text-violet-400 hover:text-violet-300 flex items-center gap-1 font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-violet-400" />
                      <span>Student 360°</span>
                    </button>
                    <a
                      href={`/admin/users/${selectedTicket.user?.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1 font-medium"
                    >
                      <span>Profile</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center font-bold text-zinc-300 text-sm">
                    {selectedTicket.user?.name ? selectedTicket.user.name.slice(0, 2).toUpperCase() : "ST"}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-xs text-white truncate">
                      {selectedTicket.user?.name || "Student"}
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate">{selectedTicket.user?.email}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/80 text-xs">
                  <div className="bg-zinc-950/80 p-2 rounded-xl">
                    <span className="text-[10px] text-zinc-500 block">Active Tier</span>
                    <span className="font-semibold text-purple-300 text-xs">
                      {activeSelected?.user?.tierName || "None (Student)"}
                    </span>
                  </div>

                  <div className="bg-zinc-950/80 p-2 rounded-xl">
                    <span className="text-[10px] text-zinc-500 block">Enrolled Courses</span>
                    <span className="font-semibold text-zinc-200 text-xs">
                      {activeSelected?.user?.enrollmentsCount || 0}
                    </span>
                  </div>

                  <div className="bg-zinc-950/80 p-2 rounded-xl">
                    <span className="text-[10px] text-zinc-500 block">Pricing Region</span>
                    <span className="font-semibold text-cyan-300 text-xs uppercase">
                      {activeSelected?.pricingRegionFormatted || activeSelected?.user?.pricingRegion || "—"}
                    </span>
                  </div>

                  <div className="bg-zinc-950/80 p-2 rounded-xl">
                    <span className="text-[10px] text-zinc-500 block">Active Devices</span>
                    <span className="font-semibold text-zinc-200 text-xs">
                      {activeSelected?.sessionSummary || "1 active session"}
                    </span>
                  </div>

                  <div className="bg-zinc-950/80 p-2 rounded-xl">
                    <span className="text-[10px] text-zinc-500 block">2FA Status</span>
                    <span className={`font-semibold text-xs ${activeSelected?.user?.mfaEnabled ? "text-emerald-400" : "text-zinc-400"}`}>
                      {activeSelected?.user?.mfaEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>

                  <div className="bg-zinc-950/80 p-2 rounded-xl">
                    <span className="text-[10px] text-zinc-500 block">Last Active</span>
                    <span className="font-semibold text-zinc-300 text-xs truncate">
                      {activeSelected?.user?.lastLoginAt ? new Date(activeSelected.user.lastLoginAt).toLocaleDateString() : "Recent"}
                    </span>
                  </div>

                  {permissions.canViewFinancialContext && (
                    <div className="bg-zinc-950/80 p-2 rounded-xl col-span-2 flex items-center justify-between">
                      <span className="text-[10px] text-zinc-500">Wallet Balance</span>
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
                <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between">
                  <span className="text-[10px] text-zinc-500 font-mono">Authoritative Region</span>
                  {hasPermission("student.region.manage") ? (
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
                    <span className="text-[10px] text-zinc-500 italic">Locked</span>
                  )}
                </div>
              </div>

              {/* Linked Course Card */}
              {activeSelected?.course && (
                <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
                  <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block">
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
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 space-y-3.5">
                <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block">
                  Assignment & Operational Routing
                </span>

                {/* Operational Team Routing */}
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400 block font-medium">Support Team</label>
                  <select
                    value={activeSelected?.team?.id || ""}
                    onChange={async (e) => {
                      const newTeamId = e.target.value;
                      await fetch("/api/admin/support", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          ticketId: selectedTicket.id,
                          teamId: newTeamId,
                        }),
                      });
                      fetchTickets();
                      fetchThread(selectedTicket.id);
                    }}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="">No Team Assigned</option>
                    {teams.map((tm: any) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name} ({tm.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400 block font-medium">Assigned Staff Specialist</label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white">
                      {selectedTicket.assignedStaff ? (
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{selectedTicket.assignedStaff.name || selectedTicket.assignedStaff.email}</span>
                          <span className="text-[10px] text-zinc-500">{selectedTicket.assignedStaff.role.replace(/_/g, " ")}</span>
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
                      className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-purple-400" />
                      <span>Take Over Ticket</span>
                    </button>
                  ) : (
                    <div className="p-2 rounded-lg bg-emerald-950/30 border border-emerald-800/40 text-[11px] text-emerald-300 text-center font-medium">
                      Assigned to you
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={() => setHandoverModalOpen(true)}
                      className="py-2 bg-zinc-900 hover:bg-zinc-800 text-cyan-300 border border-zinc-800 rounded-xl text-[11px] font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3 h-3 text-cyan-400" />
                      <span>Handover</span>
                    </button>

                    <button
                      onClick={() => setTransferModalOpen(true)}
                      className="py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-[11px] font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ArrowRight className="w-3 h-3 text-purple-400" />
                      <span>Transfer</span>
                    </button>

                    <button
                      onClick={() => setEscalateModalOpen(true)}
                      className="py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-[11px] font-semibold transition-colors flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ShieldAlert className="w-3 h-3 text-red-400" />
                      <span>Escalate</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Priority & Status Quick Controls */}
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 space-y-3.5">
                <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block">
                  Ticket Lifecycle
                </span>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400 block font-medium">Priority Level</label>
                  <select
                    value={selectedTicket.priority}
                    onChange={(e) => handleUpdatePriority(selectedTicket.id, e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="LOW">Low</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent (Red Alert)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400 block font-medium">Status Workflow</label>
                  <select
                    value={selectedTicket.status}
                    onChange={(e) => handleUpdateStatus(selectedTicket.id, e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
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
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-purple-400" />
                    <span>Support Timeline</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTimeline((prev) => !prev)}
                    className="text-xs text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <span>{showTimeline ? "Hide" : "Show"}</span>
                    {showTimeline ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {showTimeline && (
                  <div className="space-y-3 pt-2 border-t border-zinc-800/60 max-h-72 overflow-y-auto pr-1">
                    {/* Ticket Created */}
                    <div className="flex gap-2.5 text-xs">
                      <div className="w-2 h-2 rounded-full bg-blue-400 mt-1.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-200">Ticket Created</div>
                        <div className="text-[11px] text-zinc-400">
                          Opened by {selectedTicket.user?.name || selectedTicket.user?.email || "Student"}
                        </div>
                        <div className="text-[10px] text-zinc-500 font-mono mt-0.5">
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
                            <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
                              <span>{isNote ? "Internal Staff Note" : isStaff ? "Staff Reply" : "Student Message"}</span>
                              {isNote && (
                                <span className="text-[9px] px-1 rounded bg-amber-500/20 text-amber-300 font-mono">
                                  NOTE
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-400 line-clamp-2">
                              {m.content || "(Attachment only)"}
                            </div>
                            <div className="text-[10px] text-zinc-500 font-mono mt-0.5">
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
                <div className="text-center text-xs text-zinc-500 py-12">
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
          <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <ArrowRight className="w-4 h-4 text-cyan-400" />
                Transfer Support Ticket
              </h2>
              <button onClick={() => setTransferModalOpen(false)} className="text-zinc-500 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleExecuteTransfer} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Select Target Staff Member
                </label>
                <select
                  required
                  value={transferStaffId}
                  onChange={(e) => setTransferStaffId(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-cyan-500"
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
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Handoff Note (Recorded as Internal Note)
                </label>
                <textarea
                  rows={3}
                  value={transferHandoffNote}
                  onChange={(e) => setTransferHandoffNote(e.target.value)}
                  placeholder="Explain why you are transferring this ticket and what steps are needed..."
                  className="w-full p-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-cyan-500 resize-none placeholder-zinc-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold"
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

      {/* MODAL: ESCALATE TICKET */}
      {escalateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-purple-400" />
                Escalate Support Ticket
              </h2>
              <button onClick={() => setEscalateModalOpen(false)} className="text-zinc-500 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-purple-950/30 border border-purple-800/40 text-xs text-purple-300 leading-relaxed">
              Escalation transfers this ticket to a specialist handler. Routing is determined strictly by authoritative effective permissions.
            </div>

            <form onSubmit={handleExecuteEscalate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  What does this ticket need help with? *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ESCALATION_CATEGORIES.map((cat) => {
                    const isSelected = escalateCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setEscalateCategory(cat.id);
                          setEscalateRequiredCapability(cat.requiredCapability);
                          setEscalateStaffId("");
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "bg-purple-950/60 border-purple-500 text-white shadow-xs"
                            : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                        }`}
                      >
                        <div className="font-semibold text-xs text-zinc-200">{cat.label}</div>
                        <div className="text-[10px] text-zinc-500 mt-0.5 line-clamp-2">{cat.description}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-zinc-200">
                    Eligible Specialist Handler
                  </label>
                  <span className="text-[10px] text-purple-300 font-mono">
                    Capability: {escalateRequiredCapability}
                  </span>
                </div>
                <select
                  value={escalateStaffId}
                  onChange={(e) => setEscalateStaffId(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500"
                >
                  <option value="">Unassigned Specialist Pool</option>
                  {staffMembers
                    .filter(
                      (sm) =>
                        sm.role === "SUPER_ADMIN" ||
                        sm.permissions?.includes(escalateRequiredCapability)
                    )
                    .map((sm) => (
                      <option key={sm.id} value={sm.id}>
                        {sm.name || sm.email} ({sm.role.replace(/_/g, " ")}) — {sm.activeTicketsCount || 0} active
                      </option>
                    ))}
                </select>
                {!staffMembers.some(
                  (sm) =>
                    sm.role === "SUPER_ADMIN" ||
                    sm.permissions?.includes(escalateRequiredCapability)
                ) && (
                  <span className="text-[10px] text-amber-400 block mt-1">
                    No standard staff member holds this capability. The ticket will route to the Super Admin pool.
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                    Ticket Priority
                  </label>
                  <select
                    value={escalatePriority}
                    onChange={(e) => setEscalatePriority(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500"
                  >
                    <option value="LOW">Low</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent (Time-Sensitive)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                    Required Capability
                  </label>
                  <input
                    type="text"
                    disabled
                    value={escalateRequiredCapability}
                    className="w-full px-3 py-2 bg-zinc-950/70 border border-zinc-800/80 rounded-xl text-zinc-400 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  Escalation Reason & Handoff Note *
                </label>
                <textarea
                  required
                  rows={3}
                  value={escalateReason}
                  onChange={(e) => setEscalateReason(e.target.value)}
                  placeholder="Explain why this ticket requires specialist intervention and what specific action is needed..."
                  className="w-full p-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500 resize-none placeholder-zinc-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEscalateModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={escalating || !escalateReason.trim()}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-lg shadow-purple-900/30 flex items-center gap-1.5 cursor-pointer"
                >
                  {escalating && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Escalate to Specialist</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SHIFT HANDOVER */}
      {handoverModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-cyan-400" />
                Shift Handover / Ticket Transfer
              </h2>
              <button onClick={() => setHandoverModalOpen(false)} className="text-zinc-500 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-800/40 text-xs text-cyan-300 leading-relaxed">
              Record concise context for incoming staff before shift end. A private internal note will be posted automatically.
            </div>

            <form onSubmit={handleExecuteHandover} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  Handover Context & Summary *
                </label>
                <textarea
                  required
                  rows={4}
                  value={handoverSummary}
                  onChange={(e) => setHandoverSummary(e.target.value)}
                  placeholder="Summary of student issue, actions already taken, pending blockers, and immediate next steps for the next agent..."
                  className="w-full p-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-cyan-500 resize-none placeholder-zinc-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-200 mb-1.5">
                  Target Next Staff Assignee (Optional)
                </label>
                <select
                  value={handoverStaffId}
                  onChange={(e) => setHandoverStaffId(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-cyan-500"
                >
                  <option value="">Keep current / Route to queue pool</option>
                  {staffMembers.map((sm) => (
                    <option key={sm.id} value={sm.id}>
                      {sm.name || sm.email} ({sm.role.replace(/_/g, " ")}) — {sm.activeTicketsCount || 0} active
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setHandoverModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={handovering || !handoverSummary.trim()}
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-lg shadow-cyan-900/30 flex items-center gap-1.5 cursor-pointer"
                >
                  {handovering && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Record Handover</span>
                </button>
              </div>
            </form>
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
            className="w-full max-w-xl bg-zinc-950 border-l border-zinc-800 h-full p-6 overflow-y-auto space-y-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-violet-400" />
                <h2 className="text-base font-bold text-white">Student 360° Profile</h2>
              </div>
              <button
                onClick={() => setStudent360Open(false)}
                className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {student360Loading ? (
              <div className="py-20 text-center text-zinc-500 text-xs flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                <span>Loading complete 360° student data...</span>
              </div>
            ) : !student360Data ? (
              <div className="py-20 text-center text-zinc-500 text-xs">
                Unable to load student profile.
              </div>
            ) : (
              <div className="space-y-6 text-xs">
                {/* 1. Account Section */}
                <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
                  <div className="font-bold text-zinc-200 text-xs flex items-center gap-2">
                    <User className="w-4 h-4 text-purple-400" />
                    <span>Account & Identity</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Name</span>
                      <span className="font-semibold text-zinc-200">{student360Data.name || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Email</span>
                      <span className="font-mono text-zinc-300">{student360Data.email}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Account Status</span>
                      <span className="font-semibold text-emerald-400">{student360Data.status}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Registered</span>
                      <span className="text-zinc-400">{new Date(student360Data.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                {/* 2. Commerce & Regional Wallet */}
                <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-zinc-200 text-xs flex items-center gap-2">
                      <Globe className="w-4 h-4 text-cyan-400" />
                      <span>Regional Wallet & Financial State</span>
                    </div>
                    {hasPermission("student.region.manage") ? (
                      <a
                        href={`/admin/users/${student360Data.id}?tab=region-pricing`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] text-amber-400 hover:text-amber-300 font-semibold"
                      >
                        Manage Region ↗
                      </a>
                    ) : (
                      <span className="text-[10px] text-zinc-600">Locked</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Configured Region</span>
                      <span className="font-semibold text-cyan-300 uppercase">{student360Data.pricingRegion || "US"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Wallet Currency</span>
                      <span className="font-semibold text-zinc-200">{student360Data.walletCurrency || "USD"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Wallet Balance</span>
                      <span className="font-semibold text-emerald-400">
                        {student360Data.walletBalanceMinor !== undefined && student360Data.walletBalanceMinor !== null
                          ? formatMoney({
                              amountMinor: student360Data.walletBalanceMinor,
                              currency: student360Data.walletCurrency || "USD",
                              context: "detailed",
                            })
                          : activeSelected?.walletBalanceFormatted || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Wallet Eras Recorded</span>
                      <span className="text-zinc-300">{student360Data.walletEras?.length || 1} era(s)</span>
                    </div>
                  </div>
                </div>

                {/* 3. Learning & Courses */}
                <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
                  <div className="font-bold text-zinc-200 text-xs flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-emerald-400" />
                    <span>Learning & Enrolled Courses ({student360Data.enrollments?.length || 0})</span>
                  </div>
                  {student360Data.enrollments?.length === 0 ? (
                    <div className="text-zinc-500 text-xs py-2">No active enrollments.</div>
                  ) : (
                    <div className="divide-y divide-zinc-800/60 max-h-48 overflow-y-auto">
                      {student360Data.enrollments?.map((en: any) => (
                        <div key={en.id} className="py-2 flex items-center justify-between gap-2">
                          <span className="font-medium text-zinc-200 truncate">{en.course?.title || "Course"}</span>
                          <span className="font-mono text-zinc-400 shrink-0 text-[11px]">{en.progressPercentage || 0}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Active Sessions & Security */}
                <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
                  <div className="font-bold text-zinc-200 text-xs flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-purple-400" />
                    <span>Active Sessions & Security Context</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pb-2 border-b border-zinc-800/60">
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Two-Factor Authentication (2FA)</span>
                      <span className={`font-semibold ${student360Data.mfaEnabled ? "text-emerald-400" : "text-zinc-400"}`}>
                        {student360Data.mfaEnabled ? "Enabled (MFA Active)" : "Disabled (Password Only)"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Last Login / Activity</span>
                      <span className="text-zinc-300">
                        {student360Data.lastLoginAt ? new Date(student360Data.lastLoginAt).toLocaleString() : "Recently active"}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11px] font-semibold text-zinc-400">
                    Active Devices ({student360Data.sessions?.length || 0})
                  </div>
                  {student360Data.sessions?.length === 0 ? (
                    <div className="text-zinc-500 text-xs py-2">No active sessions.</div>
                  ) : (
                    <div className="space-y-2">
                      {student360Data.sessions?.map((sess: any) => (
                        <div key={sess.id} className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800/80 flex items-center justify-between">
                          <div className="min-w-0">
                            <div className="font-semibold text-zinc-300 truncate">
                              {sess.browserFamily || "Browser"} on {sess.osFamily || "OS"}
                            </div>
                            <div className="text-[10px] text-zinc-500 font-mono">
                              {sess.ipAddress ? `IP: ${sess.ipAddress} • ` : ""}Last seen: {new Date(sess.lastSeenAt).toLocaleString()}
                            </div>
                          </div>
                          <span className="text-[10px] text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                            Active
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
