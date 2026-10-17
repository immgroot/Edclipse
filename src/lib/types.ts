export type CanonicalStaffRole =
  | "SUPPORT"
  | "MODERATOR"
  | "HEAD_MODERATOR"
  | "ADMINISTRATOR"
  | "HEAD_ADMINISTRATOR"
  | "CO_FOUNDER"
  | "FOUNDER";

export type PlatformStaffRole =
  | "SUPER_ADMIN"
  | "PLATFORM_ADMIN"
  | "BILLING_ADMIN"
  | "SUPPORT_AGENT"
  | CanonicalStaffRole;

export type UserRole = "STUDENT" | "ADMIN" | PlatformStaffRole;
export type AccountStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
export type MembershipType = "NORMAL" | "UNLIMITED";

const STAFF_ROLE_SET = new Set([
  "ADMIN",
  "SUPER_ADMIN",
  "PLATFORM_ADMIN",
  "BILLING_ADMIN",
  "SUPPORT_AGENT",
  "SUPPORT",
  "MODERATOR",
  "HEAD_MODERATOR",
  "ADMINISTRATOR",
  "HEAD_ADMINISTRATOR",
  "CO_FOUNDER",
  "FOUNDER",
]);

export function isPlatformStaffRole(role?: string | null): boolean {
  if (!role) return false;
  return STAFF_ROLE_SET.has(role);
}

export function isSuperAdmin(role?: string | null): boolean {
  return role === "SUPER_ADMIN" || role === "FOUNDER";
}

/**
 * Authoritative predicate to determine if a User account holds staff-bearing authority.
 *
 * An ordinary student account with schema default staffStatus: "ACTIVE", null staffBranchId,
 * null staffRoleId, and null superAdminClaimedAt is NOT a staff-bearing account.
 *
 * An account is staff-bearing if:
 * 1. Has durable Founder / Super Admin claim (superAdminClaimedAt !== null)
 * 2. Has non-STUDENT platform role (e.g., FOUNDER, SUPPORT, ADMINISTRATOR, etc.)
 * 3. Is assigned to a staff role (staffRoleId !== null)
 * 4. Is assigned to a staff branch (staffBranchId !== null)
 */
export function isStaffBearingAccount(user?: {
  role?: string | null;
  staffRoleId?: string | null;
  staffBranchId?: string | null;
  superAdminClaimedAt?: Date | string | null;
} | null): boolean {
  if (!user) return false;
  if (user.superAdminClaimedAt != null) return true;
  if (user.role && user.role !== "STUDENT") return true;
  if (user.staffRoleId != null) return true;
  if (user.staffBranchId != null) return true;
  return false;
}

export interface SessionUser {
  userId: string;
  email?: string | null;
  role: UserRole;
  name?: string | null;
  status?: AccountStatus;
  sessionVersion?: number;
  sessionId?: string | null;
  sessionToken?: string | null;
  mfaVerified?: boolean;
  authTime?: number;
}

export type VideoProvider = "bunny" | "direct" | "r2" | "youtube" | "vimeo" | "google-drive";

export interface LectureProgress {
  currentPosition: number;
  duration: number;
  completed: boolean;
  lastWatchedAt: string;
}

export interface TagData {
  id: string;
  name: string;
  slug: string;
  color?: string | null;
  courseCount?: number;
}

export interface LectureItemData {
  id: string;
  sectionId: string;
  title: string;
  description?: string | null;
  videoProvider: VideoProvider;
  videoUrl: string;
  embedUrl?: string;
  videoMetadata?: string | null;
  duration: number;
  thumbnailUrl?: string | null;
  sortOrder: number;
  status: "DRAFT" | "PUBLISHED";
  progress?: LectureProgress | null;
  attachments?: AttachmentData[];
  resources?: ResourceItemData[];
  isBookmarked?: boolean;
  hasBunnySource?: boolean;
  hasGoogleSource?: boolean; // Deprecated: Bunny Stream is exclusive video provider
  defaultProvider?: "bunny-embed" | null;
  bunnyVideoId?: string | null;
  googleDriveId?: string | null; // Deprecated
}

export interface ResourceItemData {
  id: string;
  associationId: string;
  title: string;
  fileName: string;
  fileSize: number;
  mimeType?: string | null;
  type: string;
  role: string;
  isDownloadable: boolean;
  fileUrl: string;
}

export interface SectionItemData {
  id: string;
  courseId: string;
  title: string;
  description?: string | null;
  sortOrder: number;
  status: "DRAFT" | "PUBLISHED";
  totalDuration?: number;
  totalLectures?: number;
  completedLectures?: number;
  lectures: LectureItemData[];
}

export interface CourseData {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  category?: string | null;
  tags?: string | null;
  courseTags?: TagData[];
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  sortOrder: number;
  priceMinor?: number; // Cents (e.g. 500 = $5.00)
  currency?: string;
  accessDurationDays?: number;
  isEnrolled?: boolean;
  canEnrollFree?: boolean;
  canUseAllowance?: boolean;
  canStartTrial?: boolean;
  canPurchase?: boolean;
  allowanceCost?: number;
  accessSource?: string | null;
  accessExpiresAt?: string | Date | null;
  membershipOptions?: any[];
  membershipAccessOptions?: any[];
  freeCoursesUsed?: number;
  freeCourseAllowance?: number;
  isUnlimitedFreeCourses?: boolean;
  entitlement?: {
    enrollmentType: string;
    expiresAt?: string | null;
    isUnlimited: boolean;
    status: string;
    consumesFreeSlot: boolean;
  } | null;
  createdAt: string;
  updatedAt: string;
  sections?: SectionItemData[];
  _count?: {
    sections?: number;
    lectures?: number;
  };
  totalDuration?: number;
  totalLectures?: number;
  completedLectures?: number;
  progressPercentage?: number;
  lastWatchedLecture?: {
    id: string;
    title: string;
    sectionTitle: string;
    currentPosition: number;
    duration: number;
  } | null;
}

export interface AttachmentData {
  id: string;
  lectureId: string;
  title: string;
  fileUrl: string;
  fileType: string;
  fileSize?: string | null;
}

export interface NoteData {
  id: string;
  userId: string;
  lectureId: string;
  courseId: string;
  content: string;
  timestamp?: number | null;
  createdAt: string;
  lecture?: {
    id: string;
    title: string;
  };
  course?: {
    id: string;
    title: string;
    slug: string;
  };
}

export interface BookmarkData {
  id: string;
  userId: string;
  lectureId: string;
  courseId: string;
  createdAt: string;
  lecture: {
    id: string;
    title: string;
    duration: number;
    section: {
      title: string;
    };
  };
  course: {
    id: string;
    title: string;
    slug: string;
    thumbnailUrl?: string | null;
  };
}

export interface EnrollmentData {
  id: string;
  userId: string;
  courseId: string;
  enrollmentType: string;
  grantedAt: string;
  expiresAt?: string | null;
  isUnlimited: boolean;
  status: string;
  consumesFreeSlot: boolean;
  notes?: string | null;
  course?: {
    id: string;
    title: string;
    slug: string;
    thumbnailUrl?: string | null;
    priceMinor: number;
  };
}

export interface UserDetailData {
  id: string;
  email: string | null;
  name: string | null;
  role: UserRole;
  status: AccountStatus;
  sessionVersion: number;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  membershipType: MembershipType;
  membershipStartedAt: string | null;
  membershipExpiresAt: string | null;
  freeCourseAllowance: number;
  isUnlimitedFreeCourses: boolean;
  freeCoursesUsed: number;
  freeCoursesRemaining: number;
  createdAt: string;
  enrollments?: EnrollmentData[];
  _count?: {
    enrollments?: number;
    progress?: number;
    notes?: number;
    bookmarks?: number;
  };
}

export interface PaymentData {
  id: string;
  userId: string;
  courseId?: string | null;
  amountMinor: number;
  currency: string;
  status: string;
  paymentMethod: string;
  externalReference?: string | null;
  notes?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
  user?: {
    id: string;
    name: string | null;
    email: string | null;
  };
  course?: {
    id: string;
    title: string;
  } | null;
}
