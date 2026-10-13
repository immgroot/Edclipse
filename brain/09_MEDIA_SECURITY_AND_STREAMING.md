# Media Security & Streaming Proxy — EDCLIPSE

This document details the video streaming architecture, media obfuscation, HTTP Range forwarding, multi-quality resolution, and secure attachment delivery in **EDCLIPSE**.

---

## 1. Upstream Storage Privacy

A primary architectural requirement of EDCLIPSE is that raw Bunny Stream video IDs, Google Drive links, bucket keys, and direct video file URLs must **never** be exposed to unentitled clients.

### 1.1 Unenrolled Course Masking (`GET /api/courses/[slug]`)
When a student requests course details:
```typescript
const isEnrolled = user.role === "ADMIN" || Boolean(enrollment && !isExpired);

const maskedVideoUrl = isEnrolled ? lecture.videoUrl : null;
const maskedEmbedUrl = isEnrolled ? `/api/embed/${lecture.id}` : `/courses/${slug}`;
```
- Unenrolled students receive `videoUrl: null`, `embedUrl: "/courses/[slug]"`, and `videoMetadata: null`.
- Attachments for unenrolled students have their download URLs omitted.

---

## 2. Secure Video Streaming Proxy (`/api/video/[lectureId]`)

When an enrolled student or administrator plays a video:
1. **Authorization Check**:
   - `requireActiveUser()` verifies valid active session and matching `sessionVersion`.
   - `checkLectureEntitlement(user.id, lectureId, user.role)` verifies course enrollment.
   - Non-admins are blocked from unpublished courses/sections/lectures.
2. **Quality Rendition Resolution**:
   - If `?quality=1080p` is requested and present in `lecture.videoMetadata`, that rendition URL is selected.
   - Defaults to `lecture.videoUrl`.
3. **Google Drive Proxying**:
   - If `videoProvider === "google-drive"`, extracts the Google Drive File ID.
   - Resolves to: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`.
4. **HTTP Range Forwarding (Seeking & Scrubbing)**:
   - The client browser sends `Range: bytes=start-end`.
   - The route forwards the `Range` header upstream:
     ```typescript
     const clientRange = req.headers.get("range");
     const fetchHeaders = clientRange ? { Range: clientRange } : {};
     const upstreamRes = await fetch(sourceUrl, { headers: fetchHeaders });
     ```
   - Upstream returns `206 Partial Content`.
   - The route streams the response directly to the client without loading the entire video into server memory.

---

## 3. Secure Embed Proxy (`/api/embed/[lectureId]`)

For the Google Cloud Player (Mode A):
1. **Authorization Check**:
   - Verifies active user and lecture entitlement.
2. **Redirect to Upstream Preview**:
   - For Google Drive: redirects (`307 Temporary Redirect`) to `https://drive.google.com/file/d/${fileId}/preview`.
   - The iframe receives the authenticated preview player with cloud-transcoded qualities (1080p, 720p, 480p, 360p) and Google CC.
   - Direct drive links are never displayed in the address bar or visible in student navigation.

---

## 4. Secure Attachment Delivery (`/api/attachments/[id]`)

Attachments (PDFs, code files, archives, SRT/VTT subtitles) are served through `/api/attachments/[id]`:
- Verifies `checkAttachmentEntitlement(user.id, attachmentId, user.role)`.
- If `?vtt=true` is requested on an SRT subtitle file, dynamically converts SRT to WebVTT format using `srtToVtt()` so the HTML5 `<track>` element can render subtitles natively.
- Prevents path traversal via `getSafeAttachmentPath()` sanitization.
