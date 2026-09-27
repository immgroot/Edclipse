import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkAttachmentEntitlement } from "@/lib/auth-server";
import { getSafeAttachmentPath, detectFileType } from "@/lib/storage";
import { srtToVtt } from "@/lib/vtt-converter";
import { promises as fsPromises } from "fs";
import { extractGoogleDriveId } from "@/lib/video-providers";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error: authError } = await requireActiveUser();
  if (authError || !user) {
    if (authError === "ACCOUNT_PENDING") {
      return NextResponse.json({ error: "Your account is pending administrator approval." }, { status: 403 });
    }
    if (authError === "ACCOUNT_SUSPENDED") {
      return NextResponse.json({ error: "Your account has been suspended." }, { status: 403 });
    }
    if (authError === "ACCOUNT_REJECTED") {
      return NextResponse.json({ error: "Your account application was rejected." }, { status: 403 });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const wantContent = searchParams.get("content") === "true";
  const wantDownload = searchParams.get("download") === "true";
  const wantVtt = searchParams.get("vtt") === "true";

  try {
    const attachment = await prisma.attachment.findUnique({
      where: { id },
      include: {
        lecture: {
          include: {
            section: {
              include: {
                course: true,
              },
            },
          },
        },
      },
    });

    if (!attachment) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }

    // Security check: course entitlement
    const entitlement = await checkAttachmentEntitlement(user.id, id, user.role);
    if (!entitlement.hasAccess) {
      return NextResponse.json(
        {
          error: "Course enrollment required",
          reason: entitlement.reason || "NOT_ENROLLED",
        },
        { status: 403 }
      );
    }

    // Security check: non-admin must only access published course/section/lecture attachments
    if (!isPlatformStaffRole(user.role)) {
      const isLecturePublished = attachment.lecture.status?.toUpperCase() === "PUBLISHED";
      const isSectionPublished = attachment.lecture.section.status?.toUpperCase() === "PUBLISHED";
      const isCoursePublished = attachment.lecture.section.course.status?.toUpperCase() === "PUBLISHED";

      if (!isLecturePublished || !isSectionPublished || !isCoursePublished) {
        return NextResponse.json({ error: "Attachment not available" }, { status: 404 });
      }
    }

    const fileType = attachment.fileType || detectFileType(attachment.title);
    const filename = attachment.title.replace(/[\r\n\t"]/g, "_");

    // 1. Handling Local Storage files
    if (attachment.fileUrl.startsWith("local:")) {
      const filePath = getSafeAttachmentPath(attachment.fileUrl);
      if (!filePath) {
        return NextResponse.json({ error: "Invalid attachment path" }, { status: 400 });
      }

      try {
        const fileStat = await fsPromises.stat(filePath);
        if (!fileStat.isFile()) {
          return NextResponse.json({ error: "File not found" }, { status: 404 });
        }

        // If requested as subtitle track (.vtt / .srt)
        const isSubtitle =
          wantVtt ||
          fileType === "vtt" ||
          fileType === "srt" ||
          attachment.title.toLowerCase().endsWith(".vtt") ||
          attachment.title.toLowerCase().endsWith(".srt");

        if (isSubtitle && !wantDownload) {
          const rawText = await fsPromises.readFile(filePath, "utf8");
          const vttOutput = srtToVtt(rawText);
          return new NextResponse(vttOutput, {
            headers: {
              "Content-Type": "text/vtt; charset=utf-8",
              "Content-Disposition": "inline",
              "X-Content-Type-Options": "nosniff",
              "Access-Control-Allow-Origin": "*",
              "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
            },
          });
        }

        // If requesting raw text content for the in-app reader
        const isTextualFile = [
          "txt", "text", "log", "markdown", "md", "code", "json", "csv", "sql", "sh", "bash", "py", "js", "ts", "html", "css", "yaml", "yml"
        ].includes(fileType.toLowerCase());

        if (wantContent && isTextualFile) {
          const text = await fsPromises.readFile(filePath, "utf8");
          return NextResponse.json({
            id: attachment.id,
            title: attachment.title,
            fileType,
            content: text,
          });
        }

        const buffer = await fsPromises.readFile(filePath);

        let mimeType = "application/octet-stream";
        if (fileType === "pdf") mimeType = "application/pdf";
        else if (fileType === "txt") mimeType = "text/plain; charset=utf-8";
        else if (fileType === "markdown") mimeType = "text/markdown; charset=utf-8";
        else if (fileType === "code") mimeType = "text/plain; charset=utf-8";
        else if (fileType === "image") mimeType = "image/png";
        else if (fileType === "doc") mimeType = "application/msword";
        else if (fileType === "docx") mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

        const disposition = wantDownload ? "attachment" : "inline";

        return new NextResponse(buffer, {
          headers: {
            "Content-Type": mimeType,
            "Content-Length": buffer.length.toString(),
            "Content-Disposition": `${disposition}; filename="${encodeURIComponent(filename)}"`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-cache, no-store, must-revalidate",
          },
        });
      } catch (err) {
        console.error("Local file read error:", err);
        return NextResponse.json({ error: "Could not read stored attachment file" }, { status: 404 });
      }
    }

    // 2. Handling Remote / External URLs (e.g. Google Drive or External CDN)
    let fetchUrl = attachment.fileUrl;
    const driveId = extractGoogleDriveId(fetchUrl);
    if (driveId) {
      // Use drive direct download stream
      fetchUrl = `https://drive.usercontent.google.com/download?id=${driveId}&export=download&confirm=t`;
    }

    // Subtitle conversion for remote files
    const isRemoteSubtitle =
      wantVtt ||
      fileType === "vtt" ||
      fileType === "srt" ||
      attachment.title.toLowerCase().endsWith(".vtt") ||
      attachment.title.toLowerCase().endsWith(".srt");

    if (isRemoteSubtitle && !wantDownload) {
      try {
        const remoteRes = await fetch(fetchUrl);
        if (remoteRes.ok) {
          const rawText = await remoteRes.text();
          const vttOutput = srtToVtt(rawText);
          return new NextResponse(vttOutput, {
            headers: {
              "Content-Type": "text/vtt; charset=utf-8",
              "Content-Disposition": "inline",
              "X-Content-Type-Options": "nosniff",
              "Access-Control-Allow-Origin": "*",
              "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
            },
          });
        }
      } catch (err) {
        console.error("Remote subtitle fetch error:", err);
      }
    }

    // For in-app text content
    const isRemoteTextual = [
      "txt", "text", "log", "markdown", "md", "code", "json", "csv", "sql", "sh", "bash", "py", "js", "ts", "html", "css", "yaml", "yml"
    ].includes(fileType.toLowerCase());

    if (wantContent && isRemoteTextual) {
      try {
        const remoteRes = await fetch(fetchUrl);
        if (remoteRes.ok) {
          const text = await remoteRes.text();
          return NextResponse.json({
            id: attachment.id,
            title: attachment.title,
            fileType,
            content: text,
          });
        }
      } catch (err) {
        console.error("Remote content fetch error:", err);
      }
    }

    // Proxy the remote file stream with correct headers so the student can view inline
    try {
      const remoteRes = await fetch(fetchUrl);
      if (!remoteRes.ok) {
        return NextResponse.json({ error: "Remote resource unreachable" }, { status: 502 });
      }

      // If it is a web link, validate protocol to prevent javascript: or data: XSS
      if (fileType === "link" || attachment.fileUrl.startsWith("http://") || attachment.fileUrl.startsWith("https://")) {
        try {
          const parsed = new URL(attachment.fileUrl);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return NextResponse.json({ error: "Unsafe link protocol rejected." }, { status: 400 });
          }
          if (wantContent) {
            return NextResponse.json({
              id: attachment.id,
              title: attachment.title,
              fileType: "link",
              url: parsed.toString(),
            });
          }
          return NextResponse.redirect(parsed.toString(), 302);
        } catch {
          return NextResponse.json({ error: "Invalid link URL." }, { status: 400 });
        }
      }

      let mimeType = remoteRes.headers.get("content-type") || "application/octet-stream";
      if (fileType === "pdf") mimeType = "application/pdf";
      else if (fileType === "txt") mimeType = "text/plain; charset=utf-8";
      else if (fileType === "markdown") mimeType = "text/markdown; charset=utf-8";
      else if (fileType === "doc") mimeType = "application/msword";
      else if (fileType === "docx") mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

      const disposition = wantDownload ? "attachment" : "inline";
      const headers = new Headers();
      headers.set("Content-Type", mimeType);
      headers.set("Content-Disposition", `${disposition}; filename="${encodeURIComponent(filename)}"`);
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate");

      const len = remoteRes.headers.get("content-length");
      if (len) headers.set("Content-Length", len);

      return new NextResponse(remoteRes.body, { headers });
    } catch (err) {
      console.error("External file proxy error:", err);
      return NextResponse.json({ error: "Failed to stream attachment" }, { status: 502 });
    }
  } catch (error) {
    console.error("Attachment retrieval error:", error);
    return NextResponse.json({ error: "Failed to fetch attachment" }, { status: 500 });
  }
}
