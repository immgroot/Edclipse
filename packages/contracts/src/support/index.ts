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

export interface SupportTicketListResponse {
  success: boolean;
  queueCounts: SupportQueueCounts;
  tickets: SupportTicketSummaryDTO[];
  error?: string;
  code?: string;
}
