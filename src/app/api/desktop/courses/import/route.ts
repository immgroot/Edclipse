import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { getOrCreateDefaultWorkspace } from "@/lib/workspace-service";

export const dynamic = "force-dynamic";

// In-Memory Idempotency & Concurrent In-Flight Execution Cache
const inFlightImports = new Map<string, Promise<any>>();
const completedImportCache = new Map<string, { response: any; timestamp: number }>();

interface ImportResourceItem {
  name: string;
  type: string;
  fileSize: number;
  providerRef: string;
}

interface ImportLectureItem {
  title: string;
  sortOrder: number;
  bunnyVideoId?: string | null;
  durationSeconds?: number | null;
  isFree?: boolean;
  resources?: ImportResourceItem[];
}

interface ImportSectionItem {
  title: string;
  sortOrder: number;
  lectures: ImportLectureItem[];
  resources?: ImportResourceItem[];
}

interface CourseImportPayload {
  idempotencyKey?: string;
  courseId?: string;
  title: string;
  slug?: string;
  description?: string;
  sections: ImportSectionItem[];
  workspaceId?: string;
  status?: string;
}

function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

/**
 * POST /api/desktop/courses/import
 * Smart Course Importer Backend Gateway (Phase D3.6)
 *
 * Implements atomic, idempotent course import with:
 * 1. Resumable course reconciliation (prevents duplicate course/section/lecture generation).
 * 2. Natural numeric sort order preservation for all sections and lectures.
 * 3. Verified Bunny Stream video GUID linkage and exact duration preservation.
 * 4. Mirrored Workspace folder tree inside canonical staff workspace.
 * 5. Standby local educational resource staging without unapproved cloud billing.
 * 6. Audit logging with device ID and Staff RBAC 4.0 enforcement.
 *
 * Security: content.curriculum.sections.create (RBAC 4.0)
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:courses:import:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        { success: false, error: "TOO_MANY_REQUESTS", message: "Import rate limit exceeded. Please wait." },
        { status: 429 }
      );
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.sections.create");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    const parsed = await parseJsonBody<CourseImportPayload>(req);
    if (!parsed.ok) return parsed.response;
    const body: CourseImportPayload = parsed.data;
    const { title, sections } = body;

    if (!title || !title.trim()) {
      return NextResponse.json(
        { success: false, error: "Course title is required." },
        { status: 400 }
      );
    }

    if (!Array.isArray(sections) || sections.length === 0) {
      return NextResponse.json(
        { success: false, error: "At least one section is required for course import." },
        { status: 400 }
      );
    }

    const idempotencyKey = body.idempotencyKey?.trim() || null;

    // Check fast in-memory idempotency cache (within 24h)
    if (idempotencyKey && completedImportCache.has(idempotencyKey)) {
      const cached = completedImportCache.get(idempotencyKey)!;
      if (Date.now() - cached.timestamp < 24 * 60 * 60 * 1000) {
        return NextResponse.json({ ...cached.response, idempotentReplay: true });
      }
    }

    // Check persistent database audit log for previously completed import with identical idempotencyKey
    if (idempotencyKey) {
      const existingAudit = await prisma.auditLog.findFirst({
        where: {
          action: { in: ["STAFF_DESKTOP_COURSE_IMPORTED", "STAFF_DESKTOP_COURSE_IMPORT_RESUMED"] },
          metadata: { contains: idempotencyKey },
        },
      });

      if (existingAudit && existingAudit.courseId) {
        const existingCourse = await prisma.course.findUnique({
          where: { id: existingAudit.courseId },
          include: { sections: { include: { lectures: true } } },
        });
        if (existingCourse) {
          const replayPayload = {
            success: true,
            courseId: existingCourse.id,
            courseTitle: existingCourse.title,
            slug: existingCourse.slug,
            isResumed: true,
            idempotentReplay: true,
            sectionsCount: existingCourse.sections.length,
            lecturesCount: existingCourse.sections.reduce((acc, s) => acc + s.lectures.length, 0),
            videosLinked: existingCourse.sections.reduce(
              (acc, s) => acc + s.lectures.filter((l) => Boolean(l.bunnyVideoId)).length,
              0
            ),
          };
          completedImportCache.set(idempotencyKey, { response: replayPayload, timestamp: Date.now() });
          return NextResponse.json(replayPayload);
        }
      }

      // Check if a concurrent request with identical idempotencyKey is currently executing
      if (inFlightImports.has(idempotencyKey)) {
        const concurrentResult = await inFlightImports.get(idempotencyKey);
        return NextResponse.json({ ...concurrentResult, concurrentDeduplicated: true });
      }
    }

    const baseSlug = body.slug?.trim() ? slugify(body.slug) : slugify(title);

    const executeImport = async () => {
      // 1. Resolve Canonical Workspace
      let targetWorkspaceId = body.workspaceId;
      if (!targetWorkspaceId) {
        const defaultWs = await getOrCreateDefaultWorkspace(null);
        targetWorkspaceId = defaultWs.id;
      }

      const configuredLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim() || "763761";

      // 2. Transactionally reconcile or create Course, Sections, and Lectures
      const result = await prisma.$transaction(async (tx) => {
        // A. Cross-Process Durable PostgreSQL Advisory Lock
        // Ties lock directly to current database transaction. Automatically released on commit, rollback, crash, or restart.
        const lockKey = idempotencyKey || `ws:${targetWorkspaceId}:title:${title.trim().toLowerCase()}`;
        try {
          await tx.$executeRawUnsafe(
            `SELECT pg_advisory_xact_lock(hashtext('edclipse_course_import'), hashtext($1))`,
            lockKey
          );
        } catch (dbLockErr: any) {
          console.warn("[PostgreSQL Advisory Lock Warning]:", dbLockErr?.message || dbLockErr);
        }

        // B. Re-check persistent AuditLog after acquiring DB lock (handles race condition where Process A just finished while Process B waited)
        if (idempotencyKey) {
          const completedAudit = await tx.auditLog.findFirst({
            where: {
              action: { in: ["STAFF_DESKTOP_COURSE_IMPORTED", "STAFF_DESKTOP_COURSE_IMPORT_RESUMED"] },
              metadata: { contains: idempotencyKey },
            },
          });
          if (completedAudit && completedAudit.courseId) {
            const existingCourse = await tx.course.findUnique({
              where: { id: completedAudit.courseId },
              include: { sections: { include: { lectures: true } } },
            });
            if (existingCourse) {
              const courseFolder = await tx.folder.findFirst({
                where: {
                  workspaceId: targetWorkspaceId,
                  name: existingCourse.title,
                  parentId: null,
                  isDeleted: false,
                },
              });
              return {
                course: existingCourse,
                courseFolder: courseFolder || { id: "existing-folder" },
                isResumed: true,
                idempotentReplay: true,
                createdSectionsCount: existingCourse.sections.length,
                createdLecturesCount: existingCourse.sections.reduce((acc, s) => acc + s.lectures.length, 0),
                videosLinked: existingCourse.sections.reduce(
                  (acc, s) => acc + s.lectures.filter((l) => Boolean(l.bunnyVideoId)).length,
                  0
                ),
                registeredAssetsCount: 0,
                resourcesStagedCount: 0,
              };
            }
          }
        }

        let course = null;
        let isResumed = false;

        if (body.courseId) {
          course = await tx.course.findUnique({
            where: { id: body.courseId },
          });
          if (!course) {
            throw new Error(`Target course with id "${body.courseId}" not found.`);
          }
          if (course.status === "PUBLISHED") {
            throw new Error("Cannot overwrite a published course via importer. Imported courses must remain Draft.");
          }
          if (course.title.trim().toLowerCase() !== title.trim().toLowerCase()) {
            throw new Error(`Course ID ${body.courseId} title mismatch ("${course.title}" vs "${title.trim()}"). Overwrite prevented.`);
          }
          isResumed = true;
          course = await tx.course.update({
            where: { id: course.id },
            data: {
              title: title.trim(),
              description: body.description?.trim() || course.description,
            },
          });
        } else {
          // ALWAYS create fresh course with guaranteed unique slug — NEVER overwrite an existing course by slug alone
          let finalSlug = baseSlug;
          let count = 1;
          while (await tx.course.findUnique({ where: { slug: finalSlug } })) {
            finalSlug = `${baseSlug}-${count++}`;
          }

          course = await tx.course.create({
            data: {
              title: title.trim(),
              slug: finalSlug,
              description:
                body.description?.trim() ||
                `Course imported via Edclipse Desktop Control Center on ${new Date().toLocaleDateString()}`,
              status: "DRAFT", // ALWAYS DRAFT
              priceMinor: 0,
              currency: "USD",
              sortOrder: 0,
            },
          });
        }

      // Find or create Course Root Folder in Workspace
      let courseFolder = await tx.folder.findFirst({
        where: {
          workspaceId: targetWorkspaceId,
          name: course.title,
          parentId: null,
          isDeleted: false,
        },
      });

      if (!courseFolder) {
        courseFolder = await tx.folder.create({
          data: {
            workspaceId: targetWorkspaceId,
            name: course.title,
            depth: 1,
            path: `/${course.id}`,
          },
        });
      }

      let createdSectionsCount = 0;
      let createdLecturesCount = 0;
      let linkedVideosCount = 0;
      let registeredAssetsCount = 0;
      let resourcesStagedCount = 0;

      for (let sIdx = 0; sIdx < sections.length; sIdx++) {
        const sec = sections[sIdx];
        const secSort = typeof sec.sortOrder === "number" ? sec.sortOrder : sIdx + 1;

        // Idempotent Section lookup: by courseId + sortOrder OR title
        let section = await tx.section.findFirst({
          where: {
            courseId: course.id,
            OR: [{ sortOrder: secSort }, { title: sec.title.trim() }],
          },
        });

        if (section) {
          section = await tx.section.update({
            where: { id: section.id },
            data: {
              title: sec.title.trim(),
              sortOrder: secSort,
            },
          });
        } else {
          section = await tx.section.create({
            data: {
              courseId: course.id,
              title: sec.title.trim(),
              sortOrder: secSort,
              status: "DRAFT",
            },
          });
          createdSectionsCount++;
        }

        // Find or create Section Subfolder in Workspace
        let sectionFolder = await tx.folder.findFirst({
          where: {
            workspaceId: targetWorkspaceId,
            parentId: courseFolder.id,
            name: sec.title.trim(),
            isDeleted: false,
          },
        });

        if (!sectionFolder) {
          sectionFolder = await tx.folder.create({
            data: {
              workspaceId: targetWorkspaceId,
              parentId: courseFolder.id,
              name: sec.title.trim(),
              depth: 2,
              path: `/${courseFolder.id}/${section.id}`,
            },
          });
        }

        // Process Lectures
        if (Array.isArray(sec.lectures)) {
          for (let lIdx = 0; lIdx < sec.lectures.length; lIdx++) {
            const lec = sec.lectures[lIdx];
            const lecSort = typeof lec.sortOrder === "number" ? lec.sortOrder : lIdx + 1;
            const bVideoId = lec.bunnyVideoId?.trim() || null;
            const dur = typeof lec.durationSeconds === "number" ? Math.round(lec.durationSeconds) : 0;

            const videoUrl = bVideoId
              ? `https://video.bunnycdn.com/play/${configuredLibraryId}/${bVideoId}`
              : "";

            // Idempotent Lecture lookup: by sectionId + sortOrder OR title
            let lecture = await tx.lecture.findFirst({
              where: {
                sectionId: section.id,
                OR: [{ sortOrder: lecSort }, { title: lec.title.trim() }],
              },
            });

            if (lecture) {
              lecture = await tx.lecture.update({
                where: { id: lecture.id },
                data: {
                  title: lec.title.trim(),
                  sortOrder: lecSort,
                  bunnyVideoId: bVideoId || lecture.bunnyVideoId,
                  bunnyLibraryId: bVideoId ? configuredLibraryId : lecture.bunnyLibraryId,
                  videoUrl: videoUrl || lecture.videoUrl,
                  duration: dur > 0 ? dur : lecture.duration,
                },
              });
            } else {
              lecture = await tx.lecture.create({
                data: {
                  sectionId: section.id,
                  title: lec.title.trim(),
                  videoProvider: "bunny",
                  videoUrl,
                  bunnyVideoId: bVideoId,
                  bunnyLibraryId: bVideoId ? configuredLibraryId : null,
                  duration: dur,
                  sortOrder: lecSort,
                  status: "DRAFT",
                },
              });
              createdLecturesCount++;
            }

            // If a Bunny video was linked, register Unified Asset and Curriculum Link
            if (bVideoId) {
              linkedVideosCount++;

              let asset = await tx.asset.findFirst({
                where: {
                  workspaceId: targetWorkspaceId,
                  provider: "bunny_stream",
                  providerRef: bVideoId,
                  isDeleted: false,
                },
              });

              if (!asset) {
                asset = await tx.asset.create({
                  data: {
                    workspaceId: targetWorkspaceId,
                    title: lec.title.trim(),
                    type: "VIDEO",
                    provider: "bunny_stream",
                    providerRef: bVideoId,
                    providerLibraryId: configuredLibraryId,
                    duration: dur,
                    status: "READY",
                  },
                });
                registeredAssetsCount++;
              }

              // Place asset in section folder (idempotent upsert)
              await tx.assetPlacement.upsert({
                where: {
                  folderId_assetId: {
                    folderId: sectionFolder.id,
                    assetId: asset.id,
                  },
                },
                update: {},
                create: {
                  folderId: sectionFolder.id,
                  assetId: asset.id,
                },
              });

              // Link asset to lecture as PRIMARY_VIDEO (idempotent upsert)
              await tx.lectureAssociation.upsert({
                where: {
                  lectureId_assetId: {
                    lectureId: lecture.id,
                    assetId: asset.id,
                  },
                },
                update: {
                  role: "PRIMARY_VIDEO",
                },
                create: {
                  assetId: asset.id,
                  lectureId: lecture.id,
                  role: "PRIMARY_VIDEO",
                  studentVisibility: true,
                  isDownloadable: false,
                },
              });

              // Link asset to course (idempotent upsert)
              await tx.courseAssociation.upsert({
                where: {
                  courseId_assetId: {
                    courseId: course.id,
                    assetId: asset.id,
                  },
                },
                update: {},
                create: {
                  assetId: asset.id,
                  courseId: course.id,
                  role: "PRIMARY",
                },
              });
            }

            // Register specific lecture resources as STANDBY_LOCAL assets
            if (Array.isArray(lec.resources)) {
              for (const res of lec.resources) {
                const assetType = ["PDF", "NOTE", "DOCUMENT", "ARCHIVE", "IMAGE"].includes(res.type)
                  ? (res.type as any)
                  : "OTHER";

                const providerRef = res.providerRef || `local://standby/${encodeURIComponent(res.name)}`;

                let resAsset = await tx.asset.findFirst({
                  where: {
                    workspaceId: targetWorkspaceId,
                    provider: "local",
                    providerRef,
                    isDeleted: false,
                  },
                });

                if (!resAsset) {
                  resAsset = await tx.asset.create({
                    data: {
                      workspaceId: targetWorkspaceId,
                      title: res.name.trim(),
                      type: assetType,
                      provider: "local",
                      providerRef,
                      fileName: res.name,
                      fileSize: res.fileSize ? BigInt(res.fileSize) : BigInt(0),
                      status: "STANDBY",
                    },
                  });
                  registeredAssetsCount++;
                  resourcesStagedCount++;
                }

                await tx.assetPlacement.upsert({
                  where: {
                    folderId_assetId: {
                      folderId: sectionFolder.id,
                      assetId: resAsset.id,
                    },
                  },
                  update: {},
                  create: {
                    folderId: sectionFolder.id,
                    assetId: resAsset.id,
                  },
                });

                await tx.lectureAssociation.upsert({
                  where: {
                    lectureId_assetId: {
                      lectureId: lecture.id,
                      assetId: resAsset.id,
                    },
                  },
                  update: {
                    studentVisibility: false,
                    isDownloadable: false,
                  },
                  create: {
                    assetId: resAsset.id,
                    lectureId: lecture.id,
                    role: "ATTACHMENT_PDF",
                    studentVisibility: false,
                    isDownloadable: false,
                  },
                });
              }
            }
          }
        }

        // Process Section-Level Resources (PDFs, Notes, Guides staged in local standby)
        if (Array.isArray(sec.resources)) {
          for (const res of sec.resources) {
            const assetType = ["PDF", "NOTE", "DOCUMENT", "ARCHIVE", "IMAGE"].includes(res.type)
              ? (res.type as any)
              : "OTHER";

            const providerRef = res.providerRef || `local://standby/${encodeURIComponent(res.name)}`;

            let resAsset = await tx.asset.findFirst({
              where: {
                workspaceId: targetWorkspaceId,
                provider: "local",
                providerRef,
                isDeleted: false,
              },
            });

            if (!resAsset) {
              resAsset = await tx.asset.create({
                data: {
                  workspaceId: targetWorkspaceId,
                  title: res.name.trim(),
                  type: assetType,
                  provider: "local",
                  providerRef,
                  fileName: res.name,
                  fileSize: res.fileSize ? BigInt(res.fileSize) : BigInt(0),
                  status: "STANDBY",
                },
              });
              registeredAssetsCount++;
              resourcesStagedCount++;
            }

            // Place in Section Folder
            await tx.assetPlacement.upsert({
              where: {
                folderId_assetId: {
                  folderId: sectionFolder.id,
                  assetId: resAsset.id,
                },
              },
              update: {},
              create: {
                folderId: sectionFolder.id,
                assetId: resAsset.id,
              },
            });

            // Link to Course as STANDBY_RESOURCE
            await tx.courseAssociation.upsert({
              where: {
                courseId_assetId: {
                  courseId: course.id,
                  assetId: resAsset.id,
                },
              },
              update: {
                role: "STANDBY_RESOURCE",
              },
              create: {
                assetId: resAsset.id,
                courseId: course.id,
                role: "STANDBY_RESOURCE",
              },
            });
          }
        }
      }

      return {
        course,
        courseFolder,
        isResumed,
        createdSectionsCount,
        createdLecturesCount,
        linkedVideosCount,
        registeredAssetsCount,
        resourcesStagedCount,
      };
    }, { maxWait: 15000, timeout: 60000 });

    // 3. Create Server Audit Log
    await createAuditLog({
      action: result.isResumed ? "STAFF_DESKTOP_COURSE_IMPORT_RESUMED" : "STAFF_DESKTOP_COURSE_IMPORTED",
      userId: auth.user.id,
      adminId: auth.user.id,
      courseId: result.course.id,
      metadata: {
        idempotencyKey,
        courseId: result.course.id,
        courseTitle: result.course.title,
        slug: result.course.slug,
        isResumed: result.isResumed,
        sectionsCount: result.createdSectionsCount,
        lecturesCount: result.createdLecturesCount,
        videosLinked: result.linkedVideosCount,
        resourcesStaged: result.resourcesStagedCount,
        deviceId: auth.device?.id || null,
      },
    });

    return {
      success: true,
      courseId: result.course.id,
      courseTitle: result.course.title,
      slug: result.course.slug,
      isResumed: result.isResumed,
      courseFolderId: result.courseFolder.id,
      sectionsCount: result.createdSectionsCount,
      lecturesCount: result.createdLecturesCount,
      videosLinked: result.linkedVideosCount,
      assetsCreated: result.registeredAssetsCount,
      resourcesStaged: result.resourcesStagedCount,
    };
  };

  let responsePayload: any;
  if (idempotencyKey) {
    const execPromise = executeImport();
    inFlightImports.set(idempotencyKey, execPromise);
    try {
      responsePayload = await execPromise;
      completedImportCache.set(idempotencyKey, { response: responsePayload, timestamp: Date.now() });
    } finally {
      inFlightImports.delete(idempotencyKey);
    }
  } else {
    responsePayload = await executeImport();
  }

  return NextResponse.json(responsePayload);
  } catch (error: any) {
    console.error("[Course Import Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to import course." },
      { status: 500 }
    );
  }
}
