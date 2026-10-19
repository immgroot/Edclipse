import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  LifeBuoy,
  Search,
  Filter,
  RefreshCw,
  Send,
  Lock,
  User,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Shield,
  MessageSquare,
  UserCheck,
} from "lucide-react";
import {
  DesktopSession,
  SupportTicketSummaryDTO,
  SupportTicketDetailDTO,
  SupportQueueCounts,
  SupportTicketFilterParams,
  StaffMemberOptionDTO,
  SupportStatus,
  SupportPriority,
} from "../types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import {
  fetchSupportQueue,
  fetchTicketDetails,
  sendTicketReply,
  updateTicketStatus,
  fetchStaffOptions,
  SupportConcurrencyConflictError,
  SupportPermissionDeniedError,
} from "../services/desktopSupportDesk";
import {
  ADMIN_PORTALS,
  launchAdminPortal,
} from "../services/desktopAdminSso";

export interface SupportDeskViewProps {
  session: DesktopSession | null;
  onNavigateHome: () => void;
  onOpenAuth?: () => void;
}

type QueueTab = "ACTIVE" | "ME" | "URGENT_HIGH" | "RESOLVED" | "ALL";

export const SupportDeskView: React.FC<SupportDeskViewProps> = ({
  session,
  onNavigateHome,
  onOpenAuth,
}) => {
  // Navigation & Permission Checks
  const isSuper = Boolean(
    session?.user?.role === "SUPER_ADMIN" ||
    session?.user?.role === "FOUNDER" ||
    session?.user?.isSuperAdmin
  );

  const canViewDesk = Boolean(
    isSuper ||
    session?.capabilities?.["support.ticket.view"] ||
    session?.capabilities?.["support.desk.queue.view"]
  );

  const canReply = Boolean(isSuper || session?.capabilities?.["support.ticket.reply"]);
  const canPostInternalNotes = Boolean(
    isSuper || session?.capabilities?.["support.ticket.internal_notes.post"]
  );
  const canViewInternalNotes = Boolean(
    isSuper || session?.capabilities?.["support.ticket.internal_notes.view"]
  );
  const canChangeStatus = Boolean(
    isSuper || session?.capabilities?.["support.ticket.status.change"]
  );
  const canAssignAgent = Boolean(
    isSuper || session?.capabilities?.["support.ticket.assign_agent"]
  );

  // Queue State
  const [activeTab, setActiveTab] = useState<QueueTab>("ACTIVE");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalTickets, setTotalTickets] = useState<number>(0);

  const [queueCounts, setQueueCounts] = useState<SupportQueueCounts>({
    ACTIVE: 0,
    RESOLVED: 0,
    ME: 0,
    URGENT_HIGH: 0,
  });
  const [tickets, setTickets] = useState<SupportTicketSummaryDTO[]>([]);
  const [isLoadingQueue, setIsLoadingQueue] = useState<boolean>(true);
  const [queueError, setQueueError] = useState<string | null>(null);

  // Selected Ticket State
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [ticketDetail, setTicketDetail] = useState<SupportTicketDetailDTO | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const activeTicketIdRef = useRef<string | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const queueReqSeqRef = useRef<number>(0);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const reloadTicketDetail = () => setReloadNonce((n) => n + 1);

  // Staff Assignment State
  const [staffOptions, setStaffOptions] = useState<StaffMemberOptionDTO[]>([]);
  const [isUpdatingAssignment, setIsUpdatingAssignment] = useState<boolean>(false);
  const [assignmentConflictError, setAssignmentConflictError] = useState<string | null>(null);

  // Reply Composer State
  const [composerMode, setComposerMode] = useState<"REPLY" | "INTERNAL_NOTE">("REPLY");
  const [replyBody, setReplyBody] = useState<string>("");
  const [replyStatusUpdate, setReplyStatusUpdate] = useState<SupportStatus | "">("");
  const [isSubmittingReply, setIsSubmittingReply] = useState<boolean>(false);
  const [replyFeedback, setReplyFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Status Mutation State
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);

  // Web SSO Portal Bridge State
  const [isLaunchingWebPortal, setIsLaunchingWebPortal] = useState<boolean>(false);
  const [webPortalError, setWebPortalError] = useState<string | null>(null);

  // Load Staff Options
  useEffect(() => {
    if (!session || !canViewDesk) return;
    let isCancelled = false;

    fetchStaffOptions(session)
      .then((res) => {
        if (!isCancelled && res.success && res.staff) {
          setStaffOptions(res.staff);
        }
      })
      .catch((err) => {
        console.warn("[SupportDeskView] Staff directory fetch warning:", err);
      });

    return () => {
      isCancelled = true;
    };
  }, [session, canViewDesk]);

  // Load Queue Data
  const loadQueue = useCallback(
    async (preserveSelection: boolean = true) => {
      if (!session) return;
      const reqSeq = ++queueReqSeqRef.current;
      setIsLoadingQueue(true);
      setQueueError(null);

      const params: SupportTicketFilterParams = {
        page,
        limit: 25,
      };

      if (activeTab === "ACTIVE") params.status = "ACTIVE";
      else if (activeTab === "RESOLVED") params.status = "RESOLVED";
      else if (activeTab === "ME") params.assignedTo = "ME";
      else if (activeTab === "URGENT_HIGH") params.priority = "URGENT_HIGH";

      if (priorityFilter !== "ALL") params.priority = priorityFilter;
      if (categoryFilter !== "ALL") params.category = categoryFilter;
      if (searchQuery.trim()) params.q = searchQuery.trim();

      try {
        const res = await fetchSupportQueue(params, session);
        if (reqSeq !== queueReqSeqRef.current) {
          // Stale response: a newer queue request was dispatched; ignore this response
          return;
        }

        if (res.success) {
          setTickets(res.tickets);
          if (res.queueCounts) setQueueCounts(res.queueCounts);
          if (res.pagination) {
            setTotalPages(res.pagination.totalPages);
            setTotalTickets(res.pagination.total);
          }

          // If no ticket selected or selected ticket no longer in list, default select first
          if (!preserveSelection || !selectedTicketId) {
            if (res.tickets.length > 0) {
              setSelectedTicketId(res.tickets[0].id);
            } else {
              setSelectedTicketId(null);
              setTicketDetail(null);
            }
          }
        } else {
          setQueueError(res.error || "Failed to load ticket queue.");
        }
      } catch (err: any) {
        if (reqSeq === queueReqSeqRef.current) {
          setQueueError(err.message || "Failed to load support queue.");
        }
      } finally {
        if (reqSeq === queueReqSeqRef.current) {
          setIsLoadingQueue(false);
        }
      }
    },
    [session, activeTab, priorityFilter, categoryFilter, searchQuery, page, selectedTicketId]
  );

  useEffect(() => {
    if (session && canViewDesk) {
      loadQueue(false);
    }
  }, [activeTab, priorityFilter, categoryFilter, page, canViewDesk]);

  // Handle Search on Enter or Clear
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (page !== 1) {
      setPage(1); // Page change effect will automatically trigger loadQueue
    } else {
      loadQueue(false);
    }
  };

  // Load Ticket Detail with Stale Response Defense
  useEffect(() => {
    if (!selectedTicketId || !session || !canViewDesk) {
      setTicketDetail(null);
      return;
    }

    // Cancel in-flight prior detail request
    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
    }
    const controller = new AbortController();
    detailAbortRef.current = controller;

    activeTicketIdRef.current = selectedTicketId;
    setIsLoadingDetail(true);
    setDetailError(null);
    setAssignmentConflictError(null);
    setReplyFeedback(null);

    fetchTicketDetails(selectedTicketId, session, undefined, controller.signal)
      .then((res) => {
        // Guard against race condition: only update if this ticket is STILL selected
        if (activeTicketIdRef.current === selectedTicketId) {
          if (res.success && res.ticket) {
            setTicketDetail(res.ticket);
            // Mark as read in local summary
            setTickets((prev) =>
              prev.map((t) => (t.id === selectedTicketId ? { ...t, isUnreadForStaff: false } : t))
            );
          } else {
            setDetailError(res.error || "Failed to load ticket details.");
          }
        }
      })
      .catch((err: any) => {
        if (err.name === "AbortError" || err.message === "REQUEST_ABORTED") {
          return; // Ignore aborted requests
        }
        if (activeTicketIdRef.current === selectedTicketId) {
          setDetailError(err.message || "Failed to load ticket details.");
        }
      })
      .finally(() => {
        if (activeTicketIdRef.current === selectedTicketId) {
          setIsLoadingDetail(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedTicketId, reloadNonce, session, canViewDesk]);

  // Handle Ticket Reply or Internal Note
  const handleSubmitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !ticketDetail || !replyBody.trim()) return;

    setIsSubmittingReply(true);
    setReplyFeedback(null);

    const isNote = composerMode === "INTERNAL_NOTE";
    try {
      const res = await sendTicketReply(
        ticketDetail.id,
        {
          body: replyBody.trim(),
          isInternalNote: isNote,
          statusUpdate: replyStatusUpdate ? replyStatusUpdate : undefined,
        },
        session
      );

      if (res.success) {
        setReplyFeedback({
          type: "success",
          text: isNote ? "Internal note recorded." : "Reply sent to student.",
        });
        setReplyBody("");
        setReplyStatusUpdate("");

        // Refresh detail to show new message
        const refreshed = await fetchTicketDetails(ticketDetail.id, session);
        if (refreshed.success && refreshed.ticket) {
          setTicketDetail(refreshed.ticket);
        }
        // Refresh queue counters and summary
        loadQueue(true);
      } else {
        setReplyFeedback({ type: "error", text: res.error || "Failed to post message." });
      }
    } catch (err: any) {
      if (err instanceof SupportPermissionDeniedError) {
        setReplyFeedback({
          type: "error",
          text: `Permission denied: required capability "${err.capability}" is missing.`,
        });
      } else {
        setReplyFeedback({ type: "error", text: err.message || "Failed to post reply." });
      }
    } finally {
      setIsSubmittingReply(false);
    }
  };

  // Handle Status Update
  const handleStatusChange = async (newStatus: SupportStatus) => {
    if (!session || !ticketDetail || newStatus === ticketDetail.status) return;

    setIsUpdatingStatus(true);
    setDetailError(null);

    try {
      const res = await updateTicketStatus(
        ticketDetail.id,
        {
          status: newStatus,
        },
        session
      );

      if (res.success) {
        // Refresh ticket
        const refreshed = await fetchTicketDetails(ticketDetail.id, session);
        if (refreshed.success && refreshed.ticket) {
          setTicketDetail(refreshed.ticket);
        }
        loadQueue(true);
      } else {
        setDetailError(res.error || "Failed to update ticket status.");
      }
    } catch (err: any) {
      setDetailError(err.message || "Failed to update ticket status.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Handle Priority Update
  const handlePriorityChange = async (newPriority: SupportPriority) => {
    if (!session || !ticketDetail || newPriority === ticketDetail.priority) return;

    setIsUpdatingStatus(true);
    setDetailError(null);

    try {
      const res = await updateTicketStatus(
        ticketDetail.id,
        {
          priority: newPriority,
        },
        session
      );

      if (res.success) {
        const refreshed = await fetchTicketDetails(ticketDetail.id, session);
        if (refreshed.success && refreshed.ticket) {
          setTicketDetail(refreshed.ticket);
        }
        loadQueue(true);
      } else {
        setDetailError(res.error || "Failed to update ticket priority.");
      }
    } catch (err: any) {
      setDetailError(err.message || "Failed to update ticket priority.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Handle Staff Reassignment with Optimistic Concurrency Protection
  const handleAssignStaff = async (targetStaffId: string | null) => {
    if (!session || !ticketDetail) return;
    if (targetStaffId === ticketDetail.assignedStaff?.id) return;

    setIsUpdatingAssignment(true);
    setAssignmentConflictError(null);

    try {
      const res = await updateTicketStatus(
        ticketDetail.id,
        {
          assignedToStaffId: targetStaffId,
          expectedPreviousAssigneeId: ticketDetail.assignedStaff?.id ?? null,
        },
        session
      );

      if (res.success) {
        const refreshed = await fetchTicketDetails(ticketDetail.id, session);
        if (refreshed.success && refreshed.ticket) {
          setTicketDetail(refreshed.ticket);
        }
        loadQueue(true);
      } else {
        setAssignmentConflictError(res.error || "Failed to reassign ticket.");
      }
    } catch (err: any) {
      if (err instanceof SupportConcurrencyConflictError) {
        setAssignmentConflictError(
          "Concurrency Conflict: This ticket's assignment was modified by another staff member. Please refresh."
        );
      } else if (err instanceof SupportPermissionDeniedError) {
        setAssignmentConflictError(
          `Permission Denied: missing capability "${err.capability}".`
        );
      } else {
        setAssignmentConflictError(err.message || "Failed to assign staff member.");
      }
    } finally {
      setIsUpdatingAssignment(false);
    }
  };

  // Launch Web Admin Portal via SSO Bridge
  const handleLaunchWebPortal = async () => {
    if (!session) {
      onOpenAuth?.();
      return;
    }
    const portal = ADMIN_PORTALS.find((p) => p.id === "support");
    if (!portal) return;

    setIsLaunchingWebPortal(true);
    setWebPortalError(null);

    try {
      const res = await launchAdminPortal(portal.destination, session);
      if (!res.success) {
        setWebPortalError(res.error || "Failed to launch web support desk.");
      }
    } catch (err: any) {
      setWebPortalError(err.message || "Failed to launch web administration console.");
    } finally {
      setIsLaunchingWebPortal(false);
    }
  };

  // Authentication & Capability Enforcement
  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center max-w-md mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-brand/10 text-brand flex items-center justify-center mb-4">
          <LifeBuoy className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-content-primary mb-2">Staff Authentication Required</h2>
        <p className="text-sm text-content-secondary mb-6 leading-relaxed">
          Please sign in with your Edclipse staff credentials to access the Native Support Desk Management Console.
        </p>
        <Button variant="primary" size="md" onClick={onOpenAuth}>
          Sign In as Staff
        </Button>
      </div>
    );
  }

  if (!canViewDesk) {
    return (
      <PermissionDeniedState
        requiredCapability="support.ticket.view"
        moduleName="Support Desk Control Center"
        onBack={onNavigateHome}
      />
    );
  }

  // Priority badge styling helper
  const renderPriorityBadge = (priority: SupportPriority) => {
    switch (priority) {
      case "URGENT":
        return <Badge variant="danger" dot>{priority}</Badge>;
      case "HIGH":
        return <Badge variant="warning" dot>{priority}</Badge>;
      case "NORMAL":
        return <Badge variant="info">{priority}</Badge>;
      case "LOW":
        return <Badge variant="neutral">{priority}</Badge>;
    }
  };

  // Status badge styling helper
  const renderStatusBadge = (status: SupportStatus) => {
    switch (status) {
      case "OPEN":
        return <Badge variant="brand" dot>OPEN</Badge>;
      case "WAITING_FOR_SUPPORT":
        return <Badge variant="warning" dot>WAITING FOR STAFF</Badge>;
      case "WAITING_FOR_USER":
        return <Badge variant="info">WAITING FOR STUDENT</Badge>;
      case "RESOLVED":
        return <Badge variant="success">RESOLVED</Badge>;
      case "CLOSED":
        return <Badge variant="neutral">CLOSED</Badge>;
    }
  };

  // SLA badge styling helper
  const renderSlaBadge = (sla?: string) => {
    if (sla === "BREACHED") {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-rose-500 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/30">
          <AlertCircle className="w-3 h-3" /> SLA BREACH
        </span>
      );
    }
    if (sla === "WARNING") {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30">
          <Clock className="w-3 h-3" /> SLA AT RISK
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-500 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/30">
        <CheckCircle2 className="w-3 h-3" /> SLA HEALTHY
      </span>
    );
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-app">
      {/* View Header Bar */}
      <div className="flex items-center justify-between pb-4 border-b border-border-base shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-content-primary">Support Desk Control Center</h1>
              <Badge variant="brand" size="sm">Phase 2.2 Native</Badge>
            </div>
            <p className="text-xs text-content-secondary">
              Authoritative ticket triage, SLA governance, public replies, and protected staff notes.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {webPortalError && (
            <span className="text-xs text-rose-500 mr-2 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" /> {webPortalError}
            </span>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadQueue(true)}
            disabled={isLoadingQueue}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoadingQueue ? "animate-spin" : ""}`} />}
          >
            Refresh
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleLaunchWebPortal}
            disabled={isLaunchingWebPortal}
            leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
          >
            {isLaunchingWebPortal ? "Bridging..." : "Open in Web Portal"}
          </Button>
        </div>
      </div>

      {/* Main Split-Pane Workspace */}
      <div className="flex-1 flex overflow-hidden pt-4 gap-4">
        {/* LEFT PANE: Ticket Queue & Search */}
        <div
          data-testid="support-queue-pane"
          className="w-[380px] lg:w-[420px] flex flex-col border border-border-base rounded-xl bg-surface overflow-hidden shrink-0"
        >
          {/* Queue Tab Navigation */}
          <div className="flex border-b border-border-base bg-surface-elevated/40 p-1 gap-1 text-xs font-medium">
            <button
              onClick={() => {
                setActiveTab("ACTIVE");
                setPage(1);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-colors ${
                activeTab === "ACTIVE"
                  ? "bg-surface text-content-primary font-bold shadow-xs border border-border-base"
                  : "text-content-secondary hover:text-content-primary"
              }`}
            >
              <span>Active</span>
              {queueCounts.ACTIVE > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-brand/10 text-brand font-mono">
                  {queueCounts.ACTIVE}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab("ME");
                setPage(1);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-colors ${
                activeTab === "ME"
                  ? "bg-surface text-content-primary font-bold shadow-xs border border-border-base"
                  : "text-content-secondary hover:text-content-primary"
              }`}
            >
              <span>My Queue</span>
              {queueCounts.ME > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 font-mono">
                  {queueCounts.ME}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab("URGENT_HIGH");
                setPage(1);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-colors ${
                activeTab === "URGENT_HIGH"
                  ? "bg-surface text-content-primary font-bold shadow-xs border border-border-base"
                  : "text-content-secondary hover:text-content-primary"
              }`}
            >
              <span>Urgent</span>
              {queueCounts.URGENT_HIGH > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 font-mono">
                  {queueCounts.URGENT_HIGH}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab("RESOLVED");
                setPage(1);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-colors ${
                activeTab === "RESOLVED"
                  ? "bg-surface text-content-primary font-bold shadow-xs border border-border-base"
                  : "text-content-secondary hover:text-content-primary"
              }`}
            >
              <span>Resolved</span>
            </button>

            <button
              onClick={() => {
                setActiveTab("ALL");
                setPage(1);
              }}
              className={`px-2 flex items-center justify-center py-1.5 rounded-lg transition-colors ${
                activeTab === "ALL"
                  ? "bg-surface text-content-primary font-bold shadow-xs border border-border-base"
                  : "text-content-secondary hover:text-content-primary"
              }`}
            >
              All
            </button>
          </div>

          {/* Search & Quick Filters Bar */}
          <div className="p-3 border-b border-border-base bg-surface-subtle space-y-2">
            <form onSubmit={handleSearchSubmit} className="relative">
              <input
                type="text"
                placeholder="Search ticket #ID, subject, student..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs bg-surface border border-border-base rounded-lg pl-8 pr-3 py-1.5 text-content-primary focus:outline-none focus:border-brand transition-colors"
              />
              <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-2.5 pointer-events-none" />
            </form>

            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-1 text-[11px] text-content-secondary">
                <Filter className="w-3 h-3 text-content-muted" />
                <span>Priority:</span>
                <select
                  value={priorityFilter}
                  onChange={(e) => {
                    setPriorityFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-surface border border-border-base rounded text-content-primary px-1.5 py-0.5 text-[11px] focus:outline-none"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="URGENT">Urgent</option>
                  <option value="HIGH">High</option>
                  <option value="NORMAL">Normal</option>
                  <option value="LOW">Low</option>
                </select>
              </div>

              <div className="flex items-center gap-1 text-[11px] text-content-secondary">
                <span>Cat:</span>
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-surface border border-border-base rounded text-content-primary px-1.5 py-0.5 text-[11px] focus:outline-none max-w-[110px]"
                >
                  <option value="ALL">All Categories</option>
                  <option value="COURSE_VIDEO">Course/Video</option>
                  <option value="PAYMENT">Payment</option>
                  <option value="ACCOUNT">Account</option>
                  <option value="SUBSCRIPTION">Subscription</option>
                  <option value="TECHNICAL">Technical</option>
                  <option value="WALLET">Wallet</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>
          </div>

          {/* Ticket Queue List */}
          <div className="flex-1 overflow-y-auto divide-y divide-border-base">
            {isLoadingQueue ? (
              <div className="p-8 text-center text-xs text-content-muted space-y-2">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto text-brand opacity-60" />
                <p>Loading support tickets...</p>
              </div>
            ) : queueError ? (
              <div className="p-6 text-center text-xs text-rose-500 space-y-2">
                <AlertCircle className="w-5 h-5 mx-auto opacity-80" />
                <p>{queueError}</p>
                <Button variant="secondary" size="sm" onClick={() => loadQueue(false)}>
                  Retry
                </Button>
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-content-muted space-y-1">
                <MessageSquare className="w-6 h-6 mx-auto opacity-40 mb-2" />
                <p className="font-semibold text-content-secondary">No tickets found</p>
                <p>Adjust your search filters or check another queue tab.</p>
              </div>
            ) : (
              tickets.map((t) => {
                const isSelected = selectedTicketId === t.id;
                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTicketId(t.id)}
                    className={`p-3.5 cursor-pointer transition-colors relative ${
                      isSelected
                        ? "bg-brand/5 border-l-4 border-l-brand"
                        : "hover:bg-surface-elevated/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        {t.isUnreadForStaff && (
                          <span
                            className="w-2 h-2 rounded-full bg-brand shrink-0"
                            title="Unread user message"
                          />
                        )}
                        <span className="font-mono text-xs font-bold text-content-primary">
                          {t.reference}
                        </span>
                        {renderPriorityBadge(t.priority)}
                      </div>
                      <div className="shrink-0">{renderSlaBadge(t.calculatedSlaStatus)}</div>
                    </div>

                    <h4 className="text-xs font-semibold text-content-primary truncate mb-1">
                      {t.subject}
                    </h4>

                    <div className="flex items-center justify-between text-[11px] text-content-secondary">
                      <span className="truncate max-w-[180px]">
                        {t.userName || t.userEmail || "Student"}
                      </span>
                      <span className="text-[10px] text-content-muted">
                        {new Date(t.updatedAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    </div>

                    <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-border-base/40 text-[10px] text-content-muted">
                      <div className="flex items-center gap-1">
                        <User className="w-3 h-3 text-content-muted" />
                        <span className="truncate max-w-[120px]">
                          {t.assignedStaffName || "Unassigned"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span>{t.category}</span>
                        <span>•</span>
                        <span>{t.messagesCount} msgs</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Queue Pagination Footer */}
          {totalPages > 1 && (
            <div className="p-2 border-t border-border-base bg-surface-subtle flex items-center justify-between text-xs text-content-secondary">
              <span className="text-[11px]">
                Page {page} of {totalPages} ({totalTickets} tickets)
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={page <= 1 || isLoadingQueue}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={page >= totalPages || isLoadingQueue}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT PANE: Selected Ticket Workspace */}
        <div
          data-testid="support-detail-pane"
          className="flex-1 flex flex-col border border-border-base rounded-xl bg-surface overflow-hidden"
        >
          {!selectedTicketId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-content-muted">
              <LifeBuoy className="w-10 h-10 opacity-30 mb-3" />
              <h3 className="text-sm font-semibold text-content-secondary mb-1">
                No Ticket Selected
              </h3>
              <p className="text-xs max-w-sm leading-relaxed">
                Choose a ticket from the left queue to inspect the inquiry history, review SLA status,
                and respond.
              </p>
            </div>
          ) : isLoadingDetail ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-content-muted space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-brand opacity-60" />
              <p className="text-xs">Loading ticket details & conversation thread...</p>
            </div>
          ) : detailError ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-rose-500 space-y-2">
              <AlertCircle className="w-6 h-6 opacity-80" />
              <p className="text-xs">{detailError}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => reloadTicketDetail()}
              >
                Retry Loading
              </Button>
            </div>
          ) : !ticketDetail ? null : (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Ticket Top Meta Banner */}
              <div className="p-4 border-b border-border-base bg-surface-subtle shrink-0">
                <div className="flex items-start justify-between gap-4 mb-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-mono text-xs font-bold text-content-secondary">
                        {ticketDetail.reference}
                      </span>
                      {renderStatusBadge(ticketDetail.status)}
                      {renderPriorityBadge(ticketDetail.priority)}
                      {renderSlaBadge(ticketDetail.calculatedSlaStatus)}
                    </div>
                    <h2 className="text-base font-bold text-content-primary">
                      {ticketDetail.subject}
                    </h2>
                  </div>

                  {/* Actions / Status Change */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-content-secondary">Status:</span>
                    <select
                      value={ticketDetail.status}
                      disabled={isUpdatingStatus || !canChangeStatus}
                      onChange={(e) => handleStatusChange(e.target.value as SupportStatus)}
                      className="text-xs bg-surface border border-border-base rounded-lg px-2.5 py-1 text-content-primary font-medium focus:outline-none focus:border-brand disabled:opacity-50"
                    >
                      <option value="OPEN">Open</option>
                      <option value="WAITING_FOR_USER">Waiting for Student</option>
                      <option value="WAITING_FOR_SUPPORT">Waiting for Staff</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="CLOSED">Closed</option>
                    </select>

                    <select
                      value={ticketDetail.priority}
                      disabled={
                        isUpdatingStatus ||
                        !(isSuper || session?.capabilities?.["support.ticket.priority.change"])
                      }
                      onChange={(e) => handlePriorityChange(e.target.value as SupportPriority)}
                      className="text-xs bg-surface border border-border-base rounded-lg px-2.5 py-1 text-content-primary font-medium focus:outline-none focus:border-brand disabled:opacity-50"
                      title="Ticket Priority"
                    >
                      <option value="URGENT">Urgent</option>
                      <option value="HIGH">High</option>
                      <option value="NORMAL">Normal</option>
                      <option value="LOW">Low</option>
                    </select>
                  </div>
                </div>

                {/* Student Context & Staff Assignment Strip */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-border-base/60 text-xs">
                  {/* Student Details */}
                  <div className="flex items-center gap-2 text-content-secondary">
                    <User className="w-3.5 h-3.5 text-content-muted" />
                    <span className="font-semibold text-content-primary">
                      {ticketDetail.user.name || "Student"}
                    </span>
                    <span>({ticketDetail.user.email})</span>
                    {ticketDetail.user.membershipType && (
                      <Badge variant="brand" size="sm">
                        {ticketDetail.user.membershipType}
                      </Badge>
                    )}
                  </div>

                  {/* Staff Assignment Dropdown */}
                  <div className="flex items-center justify-end gap-2 text-content-secondary">
                    <UserCheck className="w-3.5 h-3.5 text-content-muted" />
                    <span>Assignee:</span>
                    <select
                      value={ticketDetail.assignedStaff?.id || ""}
                      disabled={isUpdatingAssignment || !canAssignAgent}
                      onChange={(e) => handleAssignStaff(e.target.value || null)}
                      className="text-xs bg-surface border border-border-base rounded-lg px-2 py-0.5 text-content-primary font-medium focus:outline-none focus:border-brand disabled:opacity-50"
                    >
                      <option value="">Unassigned</option>
                      {staffOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name || s.email} ({s.activeTicketsCount || 0} active)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Optimistic Concurrency Conflict Alert */}
                {assignmentConflictError && (
                  <div className="mt-2 p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-between text-xs text-rose-500">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {assignmentConflictError}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => reloadTicketDetail()}
                    >
                      Reload
                    </Button>
                  </div>
                )}
              </div>

              {/* Message Thread (Chronological) */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-surface-subtle/30">
                {ticketDetail.messages.length === 0 ? (
                  <p className="text-center text-xs text-content-muted py-6">
                    No messages recorded for this ticket.
                  </p>
                ) : (
                  ticketDetail.messages.map((m) => {
                    const isStaff = m.senderType === "STAFF";
                    const isNote = m.isInternalNote;

                    if (isNote) {
                      if (!canViewInternalNotes) return null;
                      return (
                        <div
                          key={m.id}
                          className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 shadow-xs"
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-amber-700 dark:text-amber-300">
                            <span className="flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5" />
                              [INTERNAL NOTE — STAFF ONLY]
                            </span>
                            <span className="text-[10px] font-mono opacity-80">
                              {new Date(m.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-xs text-content-primary whitespace-pre-wrap leading-relaxed">
                            {m.body}
                          </p>
                          <div className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                            Author: {m.senderName || "Staff Member"} (Not visible to student)
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isStaff ? "items-end" : "items-start"}`}
                      >
                        <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-content-secondary">
                          <span className="font-semibold text-content-primary">
                            {m.senderName || (isStaff ? "Edclipse Support" : "Student")}
                          </span>
                          <span>•</span>
                          <span className="text-[10px] text-content-muted">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-xs ${
                            isStaff
                              ? "bg-brand text-white rounded-tr-none"
                              : "bg-surface border border-border-base text-content-primary rounded-tl-none"
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{m.body}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Reply / Internal Note Composer Box */}
              <div className="p-3.5 border-t border-border-base bg-surface shrink-0 space-y-2">
                {/* Composer Tabs */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setComposerMode("REPLY")}
                      disabled={!canReply}
                      className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition-colors flex items-center gap-1.5 ${
                        composerMode === "REPLY"
                          ? "bg-brand text-white shadow-xs"
                          : "text-content-secondary hover:text-content-primary bg-surface-elevated"
                      } disabled:opacity-40`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Public Reply
                    </button>

                    <button
                      type="button"
                      onClick={() => setComposerMode("INTERNAL_NOTE")}
                      disabled={!canPostInternalNotes}
                      className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition-colors flex items-center gap-1.5 ${
                        composerMode === "INTERNAL_NOTE"
                          ? "bg-amber-600 text-white shadow-xs"
                          : "text-content-secondary hover:text-content-primary bg-surface-elevated"
                      } disabled:opacity-40`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Internal Staff Note
                    </button>
                  </div>

                  {composerMode === "INTERNAL_NOTE" && (
                    <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1">
                      <Shield className="w-3 h-3" />
                      Protected Note (Staff Eyes Only)
                    </span>
                  )}
                </div>

                <form onSubmit={handleSubmitReply} className="space-y-2">
                  <textarea
                    rows={3}
                    placeholder={
                      composerMode === "INTERNAL_NOTE"
                        ? "Type internal investigation notes, reproduction steps, or escalation notes..."
                        : "Type public reply to student..."
                    }
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    className="w-full text-xs p-2.5 bg-surface-subtle border border-border-base rounded-xl text-content-primary placeholder:text-content-muted focus:outline-none focus:border-brand transition-colors resize-none"
                  />

                  {/* Feedback Message */}
                  {replyFeedback && (
                    <div
                      className={`text-xs p-2 rounded-lg flex items-center gap-1.5 ${
                        replyFeedback.type === "success"
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                          : "bg-rose-500/10 text-rose-500 border border-rose-500/30"
                      }`}
                    >
                      {replyFeedback.type === "success" ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{replyFeedback.text}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-2 text-xs text-content-secondary">
                      <span>Quick Status:</span>
                      <select
                        value={replyStatusUpdate}
                        onChange={(e) => setReplyStatusUpdate(e.target.value as SupportStatus | "")}
                        className="text-xs bg-surface-elevated border border-border-base rounded px-2 py-0.5 text-content-primary focus:outline-none"
                      >
                        <option value="">Default (Auto-transition)</option>
                        <option value="OPEN">Keep Open</option>
                        <option value="WAITING_FOR_USER">Waiting for Student</option>
                        <option value="RESOLVED">Send & Resolve</option>
                      </select>
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={isSubmittingReply || !replyBody.trim()}
                      leftIcon={<Send className="w-3.5 h-3.5" />}
                      className={composerMode === "INTERNAL_NOTE" ? "!bg-amber-600 hover:!bg-amber-700 !text-white" : ""}
                    >
                      {isSubmittingReply
                        ? "Submitting..."
                        : composerMode === "INTERNAL_NOTE"
                        ? "Post Internal Note"
                        : "Send Reply"}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
