import { prisma } from "./db";
import { safeJsonParse } from "./desktop-auth";

export const MAX_FOLDER_DEPTH = 8;

export interface CreateFolderInput {
  workspaceId: string;
  name: string;
  parentId?: string | null;
  color?: string;
  icon?: string;
  actorId?: string;
  actorEmail?: string;
}

export interface MoveFolderInput {
  folderId: string;
  newParentId: string | null;
  actorId?: string;
  actorEmail?: string;
}

export interface CreateAssetInput {
  workspaceId: string;
  folderId?: string | null;
  title: string;
  type: "VIDEO" | "DOCUMENT" | "IMAGE" | "ARCHIVE" | "AUDIO" | "NOTE" | "OTHER";
  provider?: "bunny_stream" | "bunny_storage" | "local";
  providerRef: string;
  providerLibraryId?: string;
  fileName?: string;
  fileSize?: number | bigint;
  mimeType?: string;
  extension?: string;
  duration?: number;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
  status?: "READY" | "PROCESSING" | "UPLOADING" | "FAILED" | "ARCHIVED";
  metadata?: any;
  actorId?: string;
  actorEmail?: string;
}

/**
 * Retrieves or lazily initializes the default primary workspace for course management.
 */
export async function getOrCreateDefaultWorkspace(courseId?: string | null) {
  if (courseId) {
    const existingCourseWorkspace = await prisma.workspace.findFirst({
      where: { courseId },
      include: {
        _count: {
          select: { folders: true, assets: true },
        },
      },
    });
    if (existingCourseWorkspace) return existingCourseWorkspace;

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, title: true, slug: true },
    });

    if (course) {
      return prisma.workspace.create({
        data: {
          name: `${course.title} Workspace`,
          slug: `course-${course.slug}-${Date.now().toString(36)}`,
          description: `Dedicated Course Workspace for ${course.title}`,
          courseId: course.id,
          isDefault: false,
        },
        include: {
          _count: {
            select: { folders: true, assets: true },
          },
        },
      });
    }
  }

  // Global default workspace
  let defaultWs = await prisma.workspace.findFirst({
    where: { isDefault: true },
    include: {
      _count: {
        select: { folders: true, assets: true },
      },
    },
  });

  if (!defaultWs) {
    defaultWs = await prisma.workspace.create({
      data: {
        name: "Master Course Library",
        slug: "master-course-library",
        description: "Primary Edclipse Course Workspace & Unified Asset Repository",
        isDefault: true,
      },
      include: {
        _count: {
          select: { folders: true, assets: true },
        },
      },
    });
  }

  return defaultWs;
}

/**
 * List folder hierarchy for a workspace with parent-child nesting.
 */
export async function getFolderHierarchy(workspaceId: string) {
  const folders = await prisma.folder.findMany({
    where: {
      workspaceId,
      isDeleted: false,
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      _count: {
        select: { placements: true, subfolders: true },
      },
    },
  });

  return folders;
}

/**
 * Creates a new organizational folder with depth validation and materialized path.
 */
export async function createFolder(input: CreateFolderInput) {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error("Folder name cannot be empty.");
  }
  if (cleanName.includes("/") || cleanName.includes("\\")) {
    throw new Error("Folder name cannot contain slashes.");
  }

  return prisma.$transaction(async (tx) => {
    let parentPath = "/";
    let depth = 0;

    if (input.parentId) {
      const parent = await tx.folder.findUnique({
        where: { id: input.parentId },
      });
      if (!parent || parent.isDeleted) {
        throw new Error("Parent folder does not exist or has been deleted.");
      }
      if (parent.workspaceId !== input.workspaceId) {
        throw new Error("Parent folder belongs to a different workspace.");
      }
      if (parent.depth >= MAX_FOLDER_DEPTH - 1) {
        throw new Error(`Cannot create folder: maximum folder depth limit of ${MAX_FOLDER_DEPTH} reached.`);
      }
      parentPath = parent.path;
      depth = parent.depth + 1;
    }

    const folderPath = `${parentPath}${cleanName}/`;

    // Duplicate sibling name check
    const existingSibling = await tx.folder.findFirst({
      where: {
        workspaceId: input.workspaceId,
        parentId: input.parentId || null,
        name: cleanName,
        isDeleted: false,
      },
    });

    if (existingSibling) {
      throw new Error(`A folder named '${cleanName}' already exists in this location.`);
    }

    const newFolder = await tx.folder.create({
      data: {
        workspaceId: input.workspaceId,
        parentId: input.parentId || null,
        name: cleanName,
        path: folderPath,
        depth,
        color: input.color || null,
        icon: input.icon || null,
      },
    });

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: input.workspaceId,
        action: "FOLDER_CREATE",
        entityType: "FOLDER",
        entityId: newFolder.id,
        actorId: input.actorId || null,
        actorEmail: input.actorEmail || null,
        details: JSON.stringify({ name: cleanName, path: folderPath, depth }),
      },
    });

    return newFolder;
  });
}

/**
 * Moves a folder to a new parent with strict cycle detection and safe depth enforcement.
 */
export async function moveFolder(input: MoveFolderInput) {
  return prisma.$transaction(async (tx) => {
    const folder = await tx.folder.findUnique({
      where: { id: input.folderId },
    });
    if (!folder || folder.isDeleted) {
      throw new Error("Folder not found or has been deleted.");
    }

    if (input.newParentId === folder.id) {
      throw new Error("Cannot move a folder into itself.");
    }

    // Target parent verification
    let newParentPath = "/";
    let newDepth = 0;

    if (input.newParentId) {
      const newParent = await tx.folder.findUnique({
        where: { id: input.newParentId },
      });
      if (!newParent || newParent.isDeleted) {
        throw new Error("Target parent folder not found or deleted.");
      }
      if (newParent.workspaceId !== folder.workspaceId) {
        throw new Error("Target parent folder belongs to a different workspace.");
      }

      // CYCLE DETECTION: Check if target parent is a descendant of the moved folder
      if (newParent.path.startsWith(folder.path)) {
        throw new Error("Cycle detected: Cannot move a folder into one of its own subfolders.");
      }

      newParentPath = newParent.path;
      newDepth = newParent.depth + 1;
    }

    // Check sibling collision
    const existingSibling = await tx.folder.findFirst({
      where: {
        workspaceId: folder.workspaceId,
        parentId: input.newParentId || null,
        name: folder.name,
        isDeleted: false,
        id: { not: folder.id },
      },
    });
    if (existingSibling) {
      throw new Error(`A folder named '${folder.name}' already exists in the target destination.`);
    }

    // Depth check: Calculate max descendant relative depth
    const descendants = await tx.folder.findMany({
      where: {
        workspaceId: folder.workspaceId,
        path: { startsWith: folder.path },
        isDeleted: false,
      },
    });

    let maxRelativeDepth = 0;
    for (const d of descendants) {
      const rel = d.depth - folder.depth;
      if (rel > maxRelativeDepth) maxRelativeDepth = rel;
    }

    if (newDepth + maxRelativeDepth >= MAX_FOLDER_DEPTH) {
      throw new Error(`Move rejected: Exceeds safe maximum folder depth of ${MAX_FOLDER_DEPTH}.`);
    }

    const oldPath = folder.path;
    const newFolderPath = `${newParentPath}${folder.name}/`;

    // Update moved folder
    const updatedFolder = await tx.folder.update({
      where: { id: folder.id },
      data: {
        parentId: input.newParentId || null,
        path: newFolderPath,
        depth: newDepth,
      },
    });

    // Update all descendant paths and depths
    for (const d of descendants) {
      if (d.id === folder.id) continue;
      const updatedDescPath = d.path.replace(oldPath, newFolderPath);
      const updatedDescDepth = newDepth + (d.depth - folder.depth);
      await tx.folder.update({
        where: { id: d.id },
        data: {
          path: updatedDescPath,
          depth: updatedDescDepth,
        },
      });
    }

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: folder.workspaceId,
        action: "FOLDER_MOVE",
        entityType: "FOLDER",
        entityId: folder.id,
        actorId: input.actorId || null,
        actorEmail: input.actorEmail || null,
        details: JSON.stringify({ oldPath, newPath: newFolderPath, oldParent: folder.parentId, newParent: input.newParentId }),
      },
    });

    return updatedFolder;
  });
}

/**
 * Renames a folder and propagates the path update to all descendants.
 */
export async function renameFolder(folderId: string, newName: string, actorId?: string, actorEmail?: string) {
  const cleanName = newName.trim();
  if (!cleanName) {
    throw new Error("Folder name cannot be empty.");
  }
  if (cleanName.includes("/") || cleanName.includes("\\")) {
    throw new Error("Folder name cannot contain slashes.");
  }

  return prisma.$transaction(async (tx) => {
    const folder = await tx.folder.findUnique({
      where: { id: folderId },
    });
    if (!folder || folder.isDeleted) {
      throw new Error("Folder not found.");
    }

    if (folder.name === cleanName) {
      return folder;
    }

    // Check sibling duplicate
    const existing = await tx.folder.findFirst({
      where: {
        workspaceId: folder.workspaceId,
        parentId: folder.parentId,
        name: cleanName,
        isDeleted: false,
        id: { not: folderId },
      },
    });
    if (existing) {
      throw new Error(`A folder named '${cleanName}' already exists in this directory.`);
    }

    const oldPath = folder.path;
    const pathParts = oldPath.split("/").filter(Boolean);
    pathParts[pathParts.length - 1] = cleanName;
    const newPath = "/" + pathParts.join("/") + "/";

    const updated = await tx.folder.update({
      where: { id: folderId },
      data: {
        name: cleanName,
        path: newPath,
      },
    });

    // Update descendants
    const descendants = await tx.folder.findMany({
      where: {
        workspaceId: folder.workspaceId,
        path: { startsWith: oldPath },
        id: { not: folderId },
        isDeleted: false,
      },
    });

    for (const d of descendants) {
      const updatedDescPath = d.path.replace(oldPath, newPath);
      await tx.folder.update({
        where: { id: d.id },
        data: { path: updatedDescPath },
      });
    }

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: folder.workspaceId,
        action: "FOLDER_RENAME",
        entityType: "FOLDER",
        entityId: folderId,
        actorId: actorId || null,
        actorEmail: actorEmail || null,
        details: JSON.stringify({ oldName: folder.name, newName: cleanName, oldPath, newPath }),
      },
    });

    return updated;
  });
}

/**
 * Soft-deletes a folder and all its descendant subfolders without deleting underlying assets.
 */
export async function deleteFolder(folderId: string, actorId?: string, actorEmail?: string) {
  return prisma.$transaction(async (tx) => {
    const folder = await tx.folder.findUnique({
      where: { id: folderId },
    });
    if (!folder || folder.isDeleted) {
      throw new Error("Folder not found.");
    }

    const now = new Date();

    // Mark folder and descendants as deleted
    await tx.folder.updateMany({
      where: {
        workspaceId: folder.workspaceId,
        path: { startsWith: folder.path },
      },
      data: {
        isDeleted: true,
        deletedAt: now,
      },
    });

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: folder.workspaceId,
        action: "FOLDER_DELETE",
        entityType: "FOLDER",
        entityId: folderId,
        actorId: actorId || null,
        actorEmail: actorEmail || null,
        details: JSON.stringify({ path: folder.path, name: folder.name, softDeleted: true }),
      },
    });

    return { success: true, folderId };
  });
}

/**
 * Lists assets in a workspace or specific folder with filtering, pagination, and lecture links.
 */
export async function listWorkspaceAssets(options: {
  workspaceId: string;
  folderId?: string | null;
  type?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const { workspaceId, folderId, type, search, page = 1, limit = 50 } = options;
  const skip = (page - 1) * limit;

  const where: any = {
    workspaceId,
    isDeleted: false,
  };

  if (type && type !== "ALL") {
    where.type = type;
  }

  if (search && search.trim() !== "") {
    const s = search.trim();
    where.OR = [
      { title: { contains: s, mode: "insensitive" } },
      { fileName: { contains: s, mode: "insensitive" } },
      { providerRef: { contains: s, mode: "insensitive" } },
    ];
  }

  // If folderId is provided (or explicit null for unplaced assets)
  if (folderId !== undefined) {
    if (folderId === null || folderId === "ROOT" || folderId === "") {
      // Show assets placed in no folder or root
      where.placements = { none: {} };
    } else {
      where.placements = {
        some: { folderId },
      };
    }
  }

  const [assets, totalCount] = await Promise.all([
    prisma.asset.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        placements: {
          include: {
            folder: {
              select: { id: true, name: true, path: true, color: true },
            },
          },
        },
        lectureAssociations: {
          include: {
            lecture: {
              select: {
                id: true,
                title: true,
                section: {
                  select: {
                    id: true,
                    title: true,
                    course: {
                      select: { id: true, title: true, slug: true },
                    },
                  },
                },
              },
            },
          },
        },
        courseAssociations: {
          include: {
            course: {
              select: { id: true, title: true, slug: true },
            },
          },
        },
      },
    }),
    prisma.asset.count({ where }),
  ]);

  return {
    assets: assets.map((a) => ({
      ...a,
      fileSize: Number(a.fileSize),
      metadata: safeJsonParse(a.metadata, {}),
    })),
    totalCount,
    page,
    limit,
    totalPages: Math.ceil(totalCount / limit),
  };
}

/**
 * Creates or retrieves a canonical Asset and places it in an organizational folder without duplication.
 */
export async function getOrCreateAssetAndPlace(input: CreateAssetInput) {
  return prisma.$transaction(async (tx) => {
    // 1. Check if canonical asset already exists (by provider and providerRef)
    let asset = await tx.asset.findFirst({
      where: {
        workspaceId: input.workspaceId,
        provider: input.provider || "bunny_stream",
        providerRef: input.providerRef,
        isDeleted: false,
      },
    });

    let isNew = false;
    if (!asset) {
      isNew = true;
      asset = await tx.asset.create({
        data: {
          workspaceId: input.workspaceId,
          title: input.title,
          type: input.type,
          provider: input.provider || "bunny_stream",
          providerRef: input.providerRef,
          providerLibraryId: input.providerLibraryId || null,
          fileName: input.fileName || null,
          fileSize: BigInt(input.fileSize || 0),
          mimeType: input.mimeType || null,
          extension: input.extension || null,
          duration: input.duration || 0,
          width: input.width || 0,
          height: input.height || 0,
          thumbnailUrl: input.thumbnailUrl || null,
          status: input.status || "READY",
          metadata: input.metadata ? JSON.stringify(input.metadata) : null,
        },
      });

      await tx.workspaceAuditEvent.create({
        data: {
          workspaceId: input.workspaceId,
          action: "ASSET_CREATE",
          entityType: "ASSET",
          entityId: asset.id,
          actorId: input.actorId || null,
          actorEmail: input.actorEmail || null,
          details: JSON.stringify({ title: input.title, provider: input.provider, providerRef: input.providerRef }),
        },
      });
    }

    // 2. Place in target folder if folderId is provided
    if (input.folderId) {
      const existingPlacement = await tx.assetPlacement.findUnique({
        where: {
          folderId_assetId: {
            folderId: input.folderId,
            assetId: asset.id,
          },
        },
      });

      if (!existingPlacement) {
        await tx.assetPlacement.create({
          data: {
            folderId: input.folderId,
            assetId: asset.id,
          },
        });

        await tx.workspaceAuditEvent.create({
          data: {
            workspaceId: input.workspaceId,
            action: "ASSET_LINK",
            entityType: "PLACEMENT",
            entityId: asset.id,
            actorId: input.actorId || null,
            actorEmail: input.actorEmail || null,
            details: JSON.stringify({ assetId: asset.id, folderId: input.folderId }),
          },
        });
      }
    }

    return {
      ...asset,
      fileSize: Number(asset.fileSize),
      isNew,
    };
  });
}

/**
 * Removes an asset from a folder placement (without deleting the asset or underlying file).
 */
export async function removeAssetPlacement(assetId: string, folderId: string, actorId?: string, actorEmail?: string) {
  return prisma.$transaction(async (tx) => {
    const placement = await tx.assetPlacement.findUnique({
      where: {
        folderId_assetId: { folderId, assetId },
      },
      include: { asset: true },
    });

    if (!placement) {
      return { success: true };
    }

    await tx.assetPlacement.delete({
      where: {
        folderId_assetId: { folderId, assetId },
      },
    });

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: placement.asset.workspaceId,
        action: "ASSET_UNLINK",
        entityType: "PLACEMENT",
        entityId: assetId,
        actorId: actorId || null,
        actorEmail: actorEmail || null,
        details: JSON.stringify({ assetId, folderId }),
      },
    });

    return { success: true };
  });
}

/**
 * Links an asset to a lecture in the curriculum hierarchy.
 */
export async function linkAssetToLecture(params: {
  assetId: string;
  lectureId: string;
  role?: string;
  isDownloadable?: boolean;
  studentVisibility?: boolean;
  actorId?: string;
  actorEmail?: string;
}) {
  const { assetId, lectureId, role = "PRIMARY_VIDEO", isDownloadable = false, studentVisibility = true } = params;

  return prisma.$transaction(async (tx) => {
    const [asset, lecture] = await Promise.all([
      tx.asset.findUnique({
        where: { id: assetId },
        include: { workspace: true },
      }),
      tx.lecture.findUnique({
        where: { id: lectureId },
        include: { section: true },
      }),
    ]);

    if (!asset || asset.isDeleted) throw new Error("Asset not found.");
    if (!lecture) throw new Error("Lecture not found.");

    // Cross-course boundary verification: Course-dedicated workspaces cannot link across courses
    if (asset.workspace?.courseId && lecture.section?.courseId) {
      if (asset.workspace.courseId !== lecture.section.courseId) {
        throw new Error(
          `Cross-course linking prohibited: Asset belongs to course '${asset.workspace.courseId}' but lecture belongs to course '${lecture.section.courseId}'.`
        );
      }
    }

    const link = await tx.lectureAssociation.upsert({
      where: {
        lectureId_assetId: { lectureId, assetId },
      },
      create: {
        lectureId,
        assetId,
        role,
        isDownloadable,
        studentVisibility,
      },
      update: {
        role,
        isDownloadable,
        studentVisibility,
      },
    });

    // If role is PRIMARY_VIDEO and asset is Bunny video, synchronize lecture.bunnyVideoId
    if (role === "PRIMARY_VIDEO" && asset.provider === "bunny_stream") {
      await tx.lecture.update({
        where: { id: lectureId },
        data: {
          bunnyVideoId: asset.providerRef,
          bunnyLibraryId: asset.providerLibraryId || "763761",
        },
      });
    }

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: asset.workspaceId,
        action: "LECTURE_LINK",
        entityType: "LECTURE_LINK",
        entityId: assetId,
        actorId: params.actorId || null,
        actorEmail: params.actorEmail || null,
        details: JSON.stringify({ lectureId, assetId, role, isDownloadable }),
      },
    });

    return link;
  });
}

/**
 * Unlinks an asset from a lecture.
 */
export async function unlinkAssetFromLecture(assetId: string, lectureId: string, actorId?: string, actorEmail?: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.lectureAssociation.findUnique({
      where: {
        lectureId_assetId: { lectureId, assetId },
      },
      include: { asset: true },
    });

    if (!existing) return { success: true };

    await tx.lectureAssociation.delete({
      where: {
        lectureId_assetId: { lectureId, assetId },
      },
    });

    // If this was primary video, clear lecture bunnyVideoId if it matches
    const lecture = await tx.lecture.findUnique({
      where: { id: lectureId },
      select: { bunnyVideoId: true },
    });

    if (lecture?.bunnyVideoId === existing.asset.providerRef) {
      await tx.lecture.update({
        where: { id: lectureId },
        data: {
          bunnyVideoId: null,
          bunnyLibraryId: null,
        },
      });
    }

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: existing.asset.workspaceId,
        action: "LECTURE_UNLINK",
        entityType: "LECTURE_LINK",
        entityId: assetId,
        actorId: actorId || null,
        actorEmail: actorEmail || null,
        details: JSON.stringify({ lectureId, assetId }),
      },
    });

    return { success: true };
  });
}

/**
 * Places multiple assets into a target folder in a single transactional batch.
 */
export async function bulkPlaceAssets(params: {
  assetIds: string[];
  folderId: string;
  actorId?: string;
  actorEmail?: string;
}) {
  const { assetIds, folderId, actorId, actorEmail } = params;
  if (!assetIds || assetIds.length === 0) return { success: true, count: 0 };

  return prisma.$transaction(async (tx) => {
    const folder = await tx.folder.findUnique({
      where: { id: folderId },
    });
    if (!folder || folder.isDeleted) throw new Error("Target folder not found.");

    let placedCount = 0;
    for (const assetId of assetIds) {
      const existing = await tx.assetPlacement.findUnique({
        where: {
          folderId_assetId: { folderId, assetId },
        },
      });
      if (!existing) {
        await tx.assetPlacement.create({
          data: { folderId, assetId },
        });
        placedCount++;
      }
    }

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: folder.workspaceId,
        action: "BULK_PLACE",
        entityType: "PLACEMENT",
        entityId: folderId,
        actorId: actorId || null,
        actorEmail: actorEmail || null,
        details: JSON.stringify({ folderId, assetCount: placedCount, totalRequested: assetIds.length }),
      },
    });

    return { success: true, count: placedCount };
  });
}

/**
 * Unlinks multiple assets from a folder in a single transactional batch.
 */
export async function bulkUnlinkFolderPlacements(params: {
  assetIds: string[];
  folderId: string;
  actorId?: string;
  actorEmail?: string;
}) {
  const { assetIds, folderId, actorId, actorEmail } = params;
  if (!assetIds || assetIds.length === 0) return { success: true, count: 0 };

  return prisma.$transaction(async (tx) => {
    const folder = await tx.folder.findUnique({ where: { id: folderId } });
    if (!folder) throw new Error("Folder not found.");

    const res = await tx.assetPlacement.deleteMany({
      where: {
        folderId,
        assetId: { in: assetIds },
      },
    });

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId: folder.workspaceId,
        action: "BULK_UNLINK_FOLDER",
        entityType: "PLACEMENT",
        entityId: folderId,
        actorId: actorId || null,
        actorEmail: actorEmail || null,
        details: JSON.stringify({ folderId, unlinkedCount: res.count }),
      },
    });

    return { success: true, count: res.count };
  });
}

/**
 * Soft deletes multiple assets globally across the workspace.
 */
export async function bulkDeleteAssets(params: {
  assetIds: string[];
  actorId?: string;
  actorEmail?: string;
}) {
  const { assetIds, actorId, actorEmail } = params;
  if (!assetIds || assetIds.length === 0) return { success: true, count: 0 };

  return prisma.$transaction(async (tx) => {
    const now = new Date();

    const assets = await tx.asset.findMany({
      where: { id: { in: assetIds }, isDeleted: false },
      select: { id: true, workspaceId: true },
    });
    if (assets.length === 0) return { success: true, count: 0 };

    const workspaceId = assets[0].workspaceId;

    // Delete placements and lecture associations
    await tx.assetPlacement.deleteMany({
      where: { assetId: { in: assetIds } },
    });
    await tx.lectureAssociation.deleteMany({
      where: { assetId: { in: assetIds } },
    });

    const res = await tx.asset.updateMany({
      where: { id: { in: assetIds } },
      data: {
        isDeleted: true,
        deletedAt: now,
      },
    });

    await tx.workspaceAuditEvent.create({
      data: {
        workspaceId,
        action: "BULK_DELETE_ASSETS",
        entityType: "ASSET",
        entityId: workspaceId,
        actorId: actorId || null,
        actorEmail: actorEmail || null,
        details: JSON.stringify({ deletedCount: res.count, assetIds }),
      },
    });

    return { success: true, count: res.count };
  });
}
