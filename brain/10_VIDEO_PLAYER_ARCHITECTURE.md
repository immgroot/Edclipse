# Video Player Architecture — VAULT LEARN

This document details the dual-engine video player architecture implemented in `src/components/player/VideoPlayer.tsx`.

---

## 1. Dual-Engine Concept

For Google Drive video lectures, learners have different requirements:
1. Some need Google's server-transcoded resolutions (**1080p, 720p, 480p, 360p**) and Google Cloud CC for low-bandwidth connections.
2. Others need custom local controls, WebVTT subtitle files from course attachments, custom playback speed, and keyboard navigation.

To provide the best of both worlds, VAULT LEARN features a **Dual-Engine Player Architecture**:

```mermaid
graph TD
    Lecture[Google Drive Video Lecture] --> Decision{Preferred Engine}
    Decision -->|Mode A| GoogleEmbed["Google Cloud Player (iframe)\n• 1080p / 720p / 480p / 360p\n• Google Cloud CC\n• Fullscreen HUD"]
    Decision -->|Mode B| CustomHTML5["Secure Custom HTML5 Player\n• WebVTT Subtitle Tracks\n• Custom Seeking & Speed\n• Keyboard Shortcuts (Space, F, M, C)"]
    
    GoogleEmbed -.->|Switch Engine| CustomHTML5
    CustomHTML5 -.->|Switch Engine| GoogleEmbed
```

User preference is persisted in `localStorage.getItem("vault_preferred_engine")` across sessions.

---

## 2. Mode A: Google Cloud Player

Renders the original Google Drive cloud-transcoded video player inside an optimized sandbox iframe:
- **Iframe Permissions**:
  ```html
  <iframe
    src="/api/embed/[lectureId]"
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
    allowFullScreen
  />
  ```
- **Top HUD Overlay**:
  - Badge: `Google Cloud Player • 1080p • 720p • 480p • 360p • CC`
  - Engine Switcher button: `"Switch to Custom Player"`
  - Fullscreen button: Triggers `containerRef.current.requestFullscreen()`
  - Permanent One-Way `"Mark as Done"` button.

---

## 3. Mode B: Secure Custom HTML5 Player

Features a custom, dark-themed HTML5 video player:
- **Custom Controls**:
  - Play/Pause toggle
  - Scrubbing / Seek bar with buffered range indicators
  - Skip forward (+5s) / rewind (-5s) buttons
  - Volume slider and Mute toggle
  - Playback speed selector (`0.75x`, `1x`, `1.25x`, `1.5x`, `1.75x`, `2x`)
  - Subtitle / Closed Caption toggle with attached WebVTT/SRT track selection
  - Quality selector (when multi-rendition metadata is defined)
  - Picture-in-Picture toggle
  - Fullscreen button
  - Permanent `"Mark as Done"` button

---

## 4. Container Fullscreen Expansion & Responsive Styling

To ensure the video player expands to full screen in both engines:
- Dynamic CSS based on `isFullscreen` state:
  ```tsx
  className={`relative w-full bg-black overflow-hidden shadow-2xl group select-none flex items-center justify-center transition-all ${
    isFullscreen
      ? "fixed inset-0 z-50 w-screen h-screen max-w-none rounded-none border-none"
      : "aspect-video rounded-xl border border-zinc-800"
  }`}
  ```
- Listens to native `fullscreenchange` events to keep HUD and controls synchronized with browser state.

---

## 5. Keyboard Navigation Shortcuts

| Key | Action |
| :--- | :--- |
| `Space` / `K` | Toggle Play / Pause |
| `ArrowRight` | Skip forward 5 seconds |
| `ArrowLeft` | Skip backward 5 seconds |
| `F` | Toggle Fullscreen (Custom & Cloud HUD) |
| `M` | Toggle Mute |
| `C` | Toggle Subtitles / Captions |
