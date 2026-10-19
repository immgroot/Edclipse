/**
 * Edclipse Contracts — Support Desk, Ticket Queues & SLA Governance
 * Canonical types and DTOs matching the production SupportConversation database schema.
 */

export type SupportCategory =
  | "ACCOUNT"
  | "COURSE_VIDEO"
  | "PAYMENT"
  | "WALLET"
  | "SUBSCRIPTION"
  | "TECHNICAL"
  | "OTHER";

export type SupportStatus =
  | "OPEN"
  | "WAITING_FOR_USER"
  | "WAITING_FOR_SUPPORT"
  | "RESOLVED"
  | "CLOSED";

export type SupportPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export type SupportSlaStatus = "ON_TRACK" | "APPROACHING_BREACH" | "BREACHED";

export type SupportSlaDisplayStatus = "HEALTHY" | "WARNING" | "BREACHED";

export type SupportSenderType = "USER" | "STAFF";

export interface SupportAttachmentDTO {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  fileSizeBytes: number;
  createdAt: string;
}

export interface SupportMessageDTO {
  id: string;
  body: string;
  senderType: SupportSenderType;
  isInternalNote: boolean;
  createdAt: string;
  senderId?: string;
  senderName?: string | null;
  attachments?: SupportAttachmentDTO[];
}

export interface SupportTicketSummaryDTO {
  id: string;
  reference: string;
  subject: string;
  category: SupportCategory;
  status: SupportStatus;
  priority: SupportPriority;
  slaStatus: SupportSlaStatus;
  calculatedSlaStatus?: SupportSlaDisplayStatus;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  teamId: string | null;
  teamName: string | null;
  messagesCount: number;
  attachmentsCount: number;
  isUnreadForStaff: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupportQueueCounts {
  ACTIVE: number;
  RESOLVED: number;
  ME: number;
  URGENT_HIGH: number;
}

export interface SupportTicketPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SupportTicketFilterParams {
  status?: string;
  priority?: string;
  category?: string;
  assignedTo?: string;
  slaStatus?: string;
  q?: string;
  page?: number;
  limit?: number;
}

export interface StaffMemberOptionDTO {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  activeTicketsCount?: number;
}

export interface SupportTicketDetailDTO {
  id: string;
  reference: string;
  subject: string;
  category: SupportCategory;
  status: SupportStatus;
  priority: SupportPriority;
  slaStatus: SupportSlaStatus;
  calculatedSlaStatus?: SupportSlaDisplayStatus;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    status?: string | null;
    membershipType?: string | null;
    createdAt?: string;
  };
  assignedStaff: {
    id: string;
    name: string | null;
    email: string | null;
    role: string;
  } | null;
  team: {
    id: string;
    name: string;
    code: string;
  } | null;
  messages: SupportMessageDTO[];
  attachments: SupportAttachmentDTO[];
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
  resolvedByStaffId?: string | null;
  firstResponseTarget?: string | null;
  resolutionTarget?: string | null;
  firstResponseAt?: string | null;
  isUnreadForStaff: boolean;
}

export interface SupportTicketDetailResponse {
  success: boolean;
  ticket?: SupportTicketDetailDTO;
  error?: string;
  code?: string;
}

export interface SupportReplyRequest {
  body: string;
  isInternalNote?: boolean;
  statusUpdate?: SupportStatus;
}

export interface SupportStatusUpdateRequest {
  status?: SupportStatus;
  priority?: SupportPriority;
  assignedToStaffId?: string | null;
  expectedPreviousAssigneeId?: string | null;
}

export interface SupportActionResponse {
  success: boolean;
  message?: string;
  ticket?: SupportTicketDetailDTO | SupportTicketSummaryDTO;
  error?: string;
  code?: string;
}

export interface SupportTicketListResponse {
  success: boolean;
  queueCounts: SupportQueueCounts;
  tickets: SupportTicketSummaryDTO[];
  pagination?: SupportTicketPagination;
  error?: string;
  code?: string;
}
