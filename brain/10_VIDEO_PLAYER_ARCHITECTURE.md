# Video Player & Material Viewer Architecture — EDCLIPSE

This document details the dual-engine video player architecture implemented in `src/components/player/VideoPlayer.tsx` and the lecture material previewer in `src/components/player/AttachmentViewerModal.tsx`.

---

## 1. Dual-Engine Concept

For Google Drive video lectures, learners have different requirements:
1. Some need Google's server-transcoded resolutions (**1080p, 720p, 480p, 360p**) and Google Cloud CC for low-bandwidth connections.
2. Others need custom local controls, WebVTT subtitle files from course attachments, custom playback speed, and keyboard navigation.

To provide the best of both worlds, EDCLIPSE features a **Dual-Engine Player Architecture**:

```mermaid
graph TD
    Lecture[Google Drive Video Lecture] --> Decision{Preferred Engine}
    Decision -->|Mode A| GoogleEmbed["Google Cloud Player (iframe)\n• 1080p / 720p / 480p / 360p\n• Google Cloud CC\n• Fullscreen HUD & Security Watermark"]
    Decision -->|Mode B| CustomHTML5["Secure Custom HTML5 Player\n• WebVTT Subtitle Tracks\n• Custom Seeking & Speed\n• Dynamic Keyboard Shortcuts"]
    
    GoogleEmbed -.->|Switch Engine| CustomHTML5
    CustomHTML5 -.->|Switch Engine| GoogleEmbed
```

User preference is persisted in `localStorage.getItem("edclipse_preferred_engine")` across sessions.

---

## 2. Universal Container Fullscreen & Controls Placement

To guarantee that learners can toggle fullscreen cleanly regardless of whether Google Drive or custom HTML5 is active:
- Floating fullscreen buttons have been eliminated.
- **Controls Layout**: Fullscreen sits strictly inside the bottom controls bar beside Settings:
  `[Play] [−10] [+10] [0:19 / 7:21] ........ [Volume] [CC] [1x] [Settings] [Fullscreen]`
- For Google Drive mode, a clean presentation bar sits at the bottom edge containing Engine Switch, Settings, and Fullscreen.
- The `F` key event handler is mounted on `window` and handled at the top of the keydown listener, before engine branching:
  ```tsx
  if (e.code === "KeyF") {
    e.preventDefault();
    toggleFullscreen();
    return;
  }
  ```
- `toggleFullscreen()` acts on `containerRef.current`, expanding the outer container. This keeps the dynamic security watermark visible and renders correctly in both engines.

---

## 3. Google Drive Pop-Out Blocker & Source Privacy

Google Drive's preview iframe (`/preview`) natively renders a top-right pop-out icon (`↗`) that links to the Drive file viewer. Because Google Drive is cross-origin, parent DOM scripts cannot manipulate internal iframe elements directly.
- **Presentation-Layer Mask**: Edclipse positions a surgical overlay (`absolute top-0 right-0 w-16 h-14 z-20 pointer-events-auto bg-black`) over the exact pop-out corner zone.
- Any click in this top-right region is intercepted and blocked by the wrapper (`e.preventDefault()`, `e.stopPropagation()`).
- This completely prevents learners from opening Google Drive source files or navigating away from Edclipse, without blocking center video playback or bottom controls.
- Watermark (`VideoWatermark`) drifts continuously over both engines and is server-derived from session identity.

---

## 3. Dynamic Keyboard Shortcuts Guide

In `src/app/learn/[slug]/[lectureId]/LearnPlayerClient.tsx`, the Shortcuts tab inspects the active lecture's engine:
- **Google Drive Native Engine**: Explains that `F` toggles wrapper fullscreen with watermarking, while internal controls (Space, K, arrows, M, C) activate once the user clicks inside the Google Drive iframe.
- **HTML5 Player Engine**: Displays full direct player shortcuts (Space, Left/Right arrows, F, M, C).

---

## 4. Attachment & Course Material Previewer

Implemented in `src/components/player/AttachmentViewerModal.tsx` and `/api/attachments/[id]`:
1. **PDF Documents**: Direct inline rendering with zoom controls, download action, and embedded PDF viewer.
2. **Word & Office Documents (`.doc`, `.docx`, `.odt`, `.rtf`)**:
   - Dedicated Office Document card with file metadata.
   - One-click Download button.
   - Instant online preview via Google Docs Viewer for accessible cloud viewing.
3. **External Link Resources (`.url`, web links)**:
   - Dedicated Link Resource card.
   - Clean display of resource URL.
   - "Open Resource" in secure new tab (`rel="noopener noreferrer"`).
   - "Copy URL" button with clipboard feedback.
4. **Code, Data & Text Files (`.txt`, `.py`, `.js`, `.ts`, `.json`, `.sql`, `.csv`, `.md`, `.log`)**:
   - High-performance text preview with line wrap toggle and syntax highlighting styling.
