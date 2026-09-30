import { prisma } from "@/lib/db";
import { isFeatureAvailable } from "@/lib/features/service";
import { resolveCoursePresentation, CoursePresentation, UserContext } from "@/lib/presentation-resolver";

export interface ResolvedLearningTrack {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  displayOrder: number;
  isActive: boolean;
  courses: CoursePresentation[];
}

/**
 * Checks if the specialized learning tracks feature is globally enabled.
 */
export async function isTracksEnabled(): Promise<boolean> {
  return await isFeatureAvailable("feature.learning_tracks");
}

/**
 * Retrieves all active learning tracks with their courses resolved for presentation.
 */
export async function getActiveLearningTracks(
  userContext: UserContext = {}
): Promise<ResolvedLearningTrack[]> {
  const allowed = await isTracksEnabled();
  if (!allowed) {
    return [];
  }

  const tracks = await prisma.learningTrack.findMany({
    where: { isActive: true },
    orderBy: { displayOrder: "asc" },
    include: {
      trackCourses: {
        orderBy: { sortOrder: "asc" },
        include: {
          course: {
            include: {
              categoryRel: true,
              courseTags: {
                include: { tag: true },
              },
              sections: {
                where: { status: "PUBLISHED" },
                include: {
                  lectures: {
                    where: { status: "PUBLISHED" },
                  },
                },
              },
              reviews: {
                where: { status: "PUBLISHED" },
              },
            },
          },
        },
      },
    },
  });

  const resolvedTracks: ResolvedLearningTrack[] = [];

  for (const track of tracks) {
    const resolvedCourses: CoursePresentation[] = [];

    for (const tc of track.trackCourses) {
      if (!tc.course || tc.course.status !== "PUBLISHED") continue;
      const presentation = await resolveCoursePresentation(tc.course, userContext);
      resolvedCourses.push(presentation);
    }

    resolvedTracks.push({
      id: track.id,
      title: track.title,
      slug: track.slug,
      description: track.description,
      icon: track.icon,
      color: track.color,
      displayOrder: track.displayOrder,
      isActive: track.isActive,
      courses: resolvedCourses,
    });
  }

  return resolvedTracks;
}

/**
 * Retrieves a single track by slug with resolved courses.
 */
export async function getLearningTrackBySlug(
  slug: string,
  userContext: UserContext = {}
): Promise<ResolvedLearningTrack | null> {
  const track = await prisma.learningTrack.findUnique({
    where: { slug },
    include: {
      trackCourses: {
        orderBy: { sortOrder: "asc" },
        include: {
          course: {
            include: {
              categoryRel: true,
              courseTags: {
                include: { tag: true },
              },
              sections: {
                where: { status: "PUBLISHED" },
                include: {
                  lectures: {
                    where: { status: "PUBLISHED" },
                  },
                },
              },
              reviews: {
                where: { status: "PUBLISHED" },
              },
            },
          },
        },
      },
    },
  });

  if (!track || !track.isActive) {
    return null;
  }

  const resolvedCourses: CoursePresentation[] = [];
  for (const tc of track.trackCourses) {
    if (!tc.course || tc.course.status !== "PUBLISHED") continue;
    const presentation = await resolveCoursePresentation(tc.course, userContext);
    resolvedCourses.push(presentation);
  }

  return {
    id: track.id,
    title: track.title,
    slug: track.slug,
    description: track.description,
    icon: track.icon,
    color: track.color,
    displayOrder: track.displayOrder,
    isActive: track.isActive,
    courses: resolvedCourses,
  };
}
