export type UserRole = "STUDENT" | "ADMIN";

export interface SessionUser {
  userId: string;
  role: UserRole;
  name?: string;
}

export type VideoProvider = "google-drive" | "direct" | "bunny" | "r2" | "youtube" | "vimeo";

export interface LectureProgress {
  currentPosition: number;
  duration: number;
  completed: boolean;
  lastWatchedAt: string;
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
  isBookmarked?: boolean;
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
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  sortOrder: number;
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
