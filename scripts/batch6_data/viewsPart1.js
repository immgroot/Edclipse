// Views 1 to 7 for Edclipse Desktop Prototype
const icons = require('./icons');
const mockData = require('./mockData');

module.exports = {
  renderOverview() {
    return `
      <div class="space-y-6">
        <!-- Top Operational Banner -->
        <div class="p-6 rounded-xl border border-white/10 dark:border-white/10 border-black/10 bg-gradient-to-r from-purple-900/30 via-stone-900/40 to-transparent relative overflow-hidden">
          <div class="flex items-start justify-between relative z-10">
            <div>
              <div class="flex items-center gap-2 mb-2">
                <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span> Workstation Hardware Online
                </span>
                <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  NVIDIA RTX 5080 (16GB)
                </span>
              </div>
              <h2 class="text-2xl font-bold tracking-tight">Edclipse Desktop Control Center</h2>
              <p class="text-xs text-stone-400 mt-1">Native administrative workstation & neural transcription studio. Connected to production server with zero cloud API charges.</p>
            </div>
            <div class="flex items-center gap-2">
              <button onclick="switchView('studio')" class="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium transition flex items-center gap-2 shadow-lg shadow-purple-900/20">
                ${icons.subtitles} Launch Subtitle Studio
              </button>
              <button onclick="switchView('importer')" class="px-3.5 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 text-xs font-medium transition flex items-center gap-2">
                ${icons.uploadCloud} Smart Importer
              </button>
            </div>
          </div>
        </div>

        <!-- 4 Metric Cards -->
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 backdrop-blur">
            <div class="flex items-center justify-between text-xs text-stone-400 mb-2">
              <span>Local GPU VRAM</span>
              <span class="text-emerald-400 font-mono">12.4 / 16.0 GB Free</span>
            </div>
            <div class="text-2xl font-bold font-mono">76.0% Available</div>
            <div class="w-full bg-stone-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div class="bg-purple-500 h-full rounded-full" style="width: 24%"></div>
            </div>
          </div>
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 backdrop-blur">
            <div class="flex items-center justify-between text-xs text-stone-400 mb-2">
              <span>Active Subtitle Queue</span>
              <span class="text-purple-400 font-mono">1 Running • 3 Queued</span>
            </div>
            <div class="text-2xl font-bold font-mono">4 Total Jobs</div>
            <div class="w-full bg-stone-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div class="bg-emerald-500 h-full rounded-full" style="width: 68%"></div>
            </div>
          </div>
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 backdrop-blur">
            <div class="flex items-center justify-between text-xs text-stone-400 mb-2">
              <span>Bunny Stream CDN</span>
              <span class="text-blue-400 font-mono">Library 763761</span>
            </div>
            <div class="text-2xl font-bold font-mono">42 Videos Ready</div>
            <div class="w-full bg-stone-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div class="bg-blue-500 h-full rounded-full" style="width: 100%"></div>
            </div>
          </div>
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 backdrop-blur">
            <div class="flex items-center justify-between text-xs text-stone-400 mb-2">
              <span>Pending Wire Reviews</span>
              <span class="text-amber-400 font-mono">Requires Attention</span>
            </div>
            <div class="text-2xl font-bold font-mono text-amber-300">1 Wire Pending</div>
            <div class="w-full bg-stone-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div class="bg-amber-500 h-full rounded-full" style="width: 25%"></div>
            </div>
          </div>
        </div>

        <!-- Two Columns: Active Queue Progress & Recent Platform Operations -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <!-- Active Job Card -->
          <div class="lg:col-span-2 p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-4">
            <div class="flex items-center justify-between border-b border-white/5 pb-3">
              <div class="flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-purple-500 animate-ping"></span>
                <h3 class="text-sm font-semibold">Active Workstation Neural Inference (RTX 5080)</h3>
              </div>
              <span class="text-xs font-mono text-stone-400">Job: job_sub_101</span>
            </div>
            <div class="space-y-2">
              <div class="flex justify-between text-xs">
                <span class="text-stone-300 font-medium">Lecture 14: Streaming SSR and Forensic Watermarking</span>
                <span class="text-purple-400 font-mono font-semibold">68% [00:24 elapsed]</span>
              </div>
              <div class="w-full bg-stone-800 h-2.5 rounded-full overflow-hidden p-0.5">
                <div class="bg-gradient-to-r from-purple-500 to-indigo-500 h-full rounded-full transition-all duration-300" style="width: 68%"></div>
              </div>
              <p class="text-xs text-stone-400 font-mono bg-stone-950/60 p-2.5 rounded-lg border border-white/5">
                <span class="text-purple-400">Snippet:</span> "...inject the forensic canvas overlay using HMAC SHA-256 tokens directly into video pipeline..."
              </p>
            </div>
            <div class="flex items-center justify-between pt-2 text-xs text-stone-400">
              <span>Model: <strong class="text-stone-200">Faster-Whisper small (int8_float16)</strong></span>
              <div class="flex gap-2">
                <button onclick="alert('Simulation: Pausing local inference job')" class="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 transition flex items-center gap-1">${icons.pause} Pause</button>
                <button onclick="switchView('queue')" class="px-2.5 py-1 rounded bg-purple-600/30 hover:bg-purple-600/50 text-purple-200 border border-purple-500/30 transition">View Batch Queue</button>
              </div>
            </div>
          </div>

          <!-- Quick Navigation Shortcuts -->
          <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
            <h3 class="text-sm font-semibold border-b border-white/5 pb-3">Workstation Shortcuts</h3>
            <div class="space-y-1.5 text-xs">
              <button onclick="switchView('videos')" class="w-full p-2.5 rounded-lg bg-stone-800/60 hover:bg-stone-800 text-left flex items-center justify-between text-stone-200 transition">
                <span class="flex items-center gap-2">${icons.video} Bunny Video Library</span>
                <span class="text-stone-500">42 assets</span>
              </button>
              <button onclick="switchView('payments')" class="w-full p-2.5 rounded-lg bg-stone-800/60 hover:bg-stone-800 text-left flex items-center justify-between text-stone-200 transition">
                <span class="flex items-center gap-2">${icons.creditCard} Financial Ledger</span>
                <span class="text-amber-400 font-mono font-medium">1 pending</span>
              </button>
              <button onclick="switchView('access-matrix')" class="w-full p-2.5 rounded-lg bg-stone-800/60 hover:bg-stone-800 text-left flex items-center justify-between text-stone-200 transition">
                <span class="flex items-center gap-2">${icons.layers} Staff Access Matrix</span>
                <span class="text-stone-500">4 staff</span>
              </button>
              <button onclick="switchView('audit')" class="w-full p-2.5 rounded-lg bg-stone-800/60 hover:bg-stone-800 text-left flex items-center justify-between text-stone-200 transition">
                <span class="flex items-center gap-2">${icons.fileText} Audit Log Explorer</span>
                <span class="text-emerald-400">Live stream</span>
              </button>
              <button onclick="openModal('quickNavModal')" class="w-full p-2.5 rounded-lg bg-purple-900/30 hover:bg-purple-900/50 text-purple-300 border border-purple-500/20 text-left flex items-center justify-between transition mt-2">
                <span class="flex items-center gap-2">${icons.search} Command Palette</span>
                <kbd class="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono">Ctrl+K</kbd>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  renderActivity() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Local Workstation Activity Log</h2>
            <p class="text-xs text-stone-400">Permanent local audit ledger of neural transcriptions, TUS uploads, and session events.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="alert('Simulation: Clearing local history buffer')" class="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 border border-white/10 transition">Clear Buffer</button>
          </div>
        </div>
        <div class="border border-white/10 rounded-xl overflow-hidden bg-stone-900/40">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950/80 text-stone-400 uppercase tracking-wider text-[10px] border-b border-white/10">
              <tr>
                <th class="py-2.5 px-4">Timestamp</th>
                <th class="py-2.5 px-4">Event Category</th>
                <th class="py-2.5 px-4">Operation Description</th>
                <th class="py-2.5 px-4">Target Resource</th>
                <th class="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5 font-mono text-[11px]">
              <tr class="hover:bg-white/[0.02] h-10">
                <td class="py-2 px-4 text-stone-400">2026-10-22 11:24:02</td>
                <td class="py-2 px-4 text-purple-400 font-sans font-medium">NEURAL_TRANSCRIBE</td>
                <td class="py-2 px-4 text-stone-200 font-sans">Batch job job_sub_101 started on RTX 5080</td>
                <td class="py-2 px-4 text-stone-400">Lecture 14 (Next.js 15)</td>
                <td class="py-2 px-4 text-right"><span class="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-[10px]">RUNNING</span></td>
              </tr>
              <tr class="hover:bg-white/[0.02] h-10">
                <td class="py-2 px-4 text-stone-400">2026-10-22 10:48:15</td>
                <td class="py-2 px-4 text-blue-400 font-sans font-medium">TUS_RESUME_CHUNK</td>
                <td class="py-2 px-4 text-stone-200 font-sans">TUS chunk 14 uploaded with 0 byte corruption</td>
                <td class="py-2 px-4 text-stone-400">bny_vid_84920192</td>
                <td class="py-2 px-4 text-right"><span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px]">SUCCESS</span></td>
              </tr>
              <tr class="hover:bg-white/[0.02] h-10">
                <td class="py-2 px-4 text-stone-400">2026-10-22 10:15:00</td>
                <td class="py-2 px-4 text-emerald-400 font-sans font-medium">DEVICE_HEARTBEAT</td>
                <td class="py-2 px-4 text-stone-200 font-sans">60s fail-closed watchdog revalidated session</td>
                <td class="py-2 px-4 text-stone-400">/api/desktop/me</td>
                <td class="py-2 px-4 text-right"><span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px]">VERIFIED</span></td>
              </tr>
              <tr class="hover:bg-white/[0.02] h-10">
                <td class="py-2 px-4 text-stone-400">2026-10-22 09:30:11</td>
                <td class="py-2 px-4 text-amber-400 font-sans font-medium">SUBTITLE_EXPORT</td>
                <td class="py-2 px-4 text-stone-200 font-sans">WebVTT file generated and synced to local workspace</td>
                <td class="py-2 px-4 text-stone-400">Lecture 09 (WCAG 2.1)</td>
                <td class="py-2 px-4 text-right"><span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px]">SAVED</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderCurriculum() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Curriculum & Course Catalog</h2>
            <p class="text-xs text-stone-400">Explore published courses, manage section structures, and inspect lesson syllabus metadata.</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-mono text-stone-400">4 Published Courses</span>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${mockData.courses.map(c => `
            <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 space-y-3 hover:border-purple-500/40 transition">
              <div class="flex items-start justify-between">
                <div>
                  <span class="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30 uppercase tracking-wider">${c.tier} Tier</span>
                  <h3 class="text-sm font-bold text-stone-100 mt-1">${c.title}</h3>
                </div>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-400">${c.syncStatus}</span>
              </div>
              <div class="grid grid-cols-3 gap-2 text-xs text-stone-400 border-y border-white/5 py-2 font-mono">
                <div>Sections: <strong class="text-stone-200">${c.sectionsCount}</strong></div>
                <div>Lectures: <strong class="text-stone-200">${c.lecturesCount}</strong></div>
                <div>Duration: <strong class="text-stone-200">${c.durationMinutes}m</strong></div>
              </div>
              <div class="text-[11px] font-mono text-stone-500 truncate">
                Folder: ${c.localFolder}
              </div>
              <div class="flex items-center justify-end gap-2 pt-1">
                <button onclick="switchView('workspace')" class="px-2.5 py-1.5 rounded bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 transition flex items-center gap-1">${icons.folderTree} Open Workspace</button>
                <button onclick="switchView('studio')" class="px-2.5 py-1.5 rounded bg-purple-600 hover:bg-purple-500 text-xs text-white transition flex items-center gap-1">${icons.subtitles} Subtitles</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  renderVideos() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Media Library — Bunny Stream CDN</h2>
            <p class="text-xs text-stone-400">Authoritative video library in Bunny Stream Library 763761 with dynamic anti-piracy watermarking.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="openModal('uploadModal')" class="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium text-white transition flex items-center gap-1.5 shadow-sm">
              ${icons.uploadCloud} Upload Video
            </button>
          </div>
        </div>

        <div class="border border-white/10 rounded-xl overflow-hidden bg-stone-900/40">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950/80 text-stone-400 uppercase tracking-wider text-[10px] border-b border-white/10">
              <tr>
                <th class="py-2.5 px-4">Video Title</th>
                <th class="py-2.5 px-4">Bunny GUID</th>
                <th class="py-2.5 px-4">Resolution</th>
                <th class="py-2.5 px-4">Duration</th>
                <th class="py-2.5 px-4">File Size</th>
                <th class="py-2.5 px-4">Subtitles</th>
                <th class="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5 font-mono text-[11px]">
              ${mockData.videos.map(v => `
                <tr class="hover:bg-white/[0.02] h-10">
                  <td class="py-2 px-4 font-sans text-stone-200 font-medium">${v.title}</td>
                  <td class="py-2 px-4 text-stone-400">${v.guid}</td>
                  <td class="py-2 px-4"><span class="px-1.5 py-0.5 rounded bg-stone-800 text-stone-300 text-[10px]">${v.resolution}</span></td>
                  <td class="py-2 px-4 text-stone-300">${Math.floor(v.durationSeconds/60)}m ${v.durationSeconds%60}s</td>
                  <td class="py-2 px-4 text-stone-400">${v.sizeMb} MB</td>
                  <td class="py-2 px-4"><span class="px-2 py-0.5 rounded-full ${v.subtitlesCount > 0 ? 'bg-purple-500/20 text-purple-300' : 'bg-stone-800 text-stone-500'} text-[10px]">${v.subtitlesCount} tracks</span></td>
                  <td class="py-2 px-4 text-right">
                    <button onclick="openVideoDetails('${v.guid}')" class="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[11px] font-sans transition">Details</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderWorkspace() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Course Workspace & Asset Explorer</h2>
            <p class="text-xs text-stone-400">Local workstation filesystem synchronization bound to root <code class="font-mono text-purple-300">E:\\EdclipseWorkspace</code>.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="alert('Simulation: Refreshing local workspace folders')" class="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 border border-white/10 transition flex items-center gap-1.5">
              ${icons.refreshCw} Sync Folders
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 space-y-2">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-stone-400 mb-2">Folder Tree</h3>
            <div class="space-y-1 text-xs font-mono">
              <div class="p-2 rounded bg-purple-950/40 border border-purple-500/30 text-purple-300 flex items-center gap-2">
                ${icons.folderTree} <span>/nextjs-15-scale</span>
              </div>
              <div class="pl-4 space-y-1 text-stone-400">
                <div class="p-1.5 rounded hover:bg-stone-800/50 flex items-center gap-2">
                  <span>📁</span> <span>/01-introduction</span>
                </div>
                <div class="p-1.5 rounded hover:bg-stone-800/50 flex items-center gap-2">
                  <span>📁</span> <span>/02-edge-runtime</span>
                </div>
                <div class="p-1.5 rounded hover:bg-stone-800/50 flex items-center gap-2">
                  <span>📁</span> <span>/03-forensic-watermark</span>
                </div>
              </div>
              <div class="p-2 rounded hover:bg-stone-800/60 text-stone-400 flex items-center gap-2">
                ${icons.folderTree} <span>/postgres-16-internals</span>
              </div>
              <div class="p-2 rounded hover:bg-stone-800/60 text-stone-400 flex items-center gap-2">
                ${icons.folderTree} <span>/neural-workstations</span>
              </div>
            </div>
          </div>

          <div class="md:col-span-2 p-4 rounded-xl border border-white/10 bg-stone-900/50 space-y-4">
            <div class="flex items-center justify-between border-b border-white/5 pb-2">
              <h3 class="text-xs font-semibold text-stone-300">Files in <code class="text-purple-300 font-mono">/nextjs-15-scale/03-forensic-watermark</code></h3>
              <span class="text-[11px] font-mono text-stone-500">3 files (644.2 MB)</span>
            </div>
            <div class="space-y-2 text-xs font-mono">
              <div class="p-3 rounded-lg bg-stone-800/40 border border-white/5 flex items-center justify-between">
                <div class="flex items-center gap-2 text-stone-200">
                  <span>🎥</span>
                  <div>
                    <div class="font-sans font-medium text-stone-100">Lecture_14_Streaming_SSR_and_Forensic_Watermark.mp4</div>
                    <div class="text-[10px] text-stone-400">428.5 MB • 19m 05s • 1080p</div>
                  </div>
                </div>
                <button onclick="switchView('studio')" class="px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-500 text-white text-xs font-sans transition">Transcribe</button>
              </div>
              <div class="p-3 rounded-lg bg-stone-800/40 border border-white/5 flex items-center justify-between">
                <div class="flex items-center gap-2 text-stone-200">
                  <span>📝</span>
                  <div>
                    <div class="font-sans font-medium text-stone-100">Lecture_14_subtitles_en.vtt</div>
                    <div class="text-[10px] text-stone-400">18.4 KB • WebVTT Format • 184 cues</div>
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[10px]">SYNCED TO CDN</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  renderImporter() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Smart Course Importer (Phase 2D TUS 1.0.0 Resilient Pipeline)</h2>
            <p class="text-xs text-stone-400">Direct chunked video uploads with persistent standby queue, zero byte corruption, and proactive token renewal.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="openModal('uploadModal')" class="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium text-white transition flex items-center gap-1.5">
              ${icons.uploadCloud} Enqueue Video Asset
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50">
            <div class="text-xs text-stone-400">Standby Queue Storage</div>
            <div class="text-lg font-bold font-mono mt-1">importer_queue_usr_01.json</div>
            <div class="text-[11px] text-emerald-400 mt-1">Atomic .tmp sync with 0-credential invariant</div>
          </div>
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50">
            <div class="text-xs text-stone-400">TUS Chunk Offset Verification</div>
            <div class="text-lg font-bold font-mono mt-1">Byte-Level Resume</div>
            <div class="text-[11px] text-purple-400 mt-1">Proactive (<60s) ticket refresh</div>
          </div>
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50">
            <div class="text-xs text-stone-400">Concurrency Ceiling</div>
            <div class="text-lg font-bold font-mono mt-1">Bounded (Max 2)</div>
            <div class="text-[11px] text-stone-400 mt-1">Prevents local network starvation</div>
          </div>
        </div>

        <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
          <h3 class="text-sm font-semibold border-b border-white/5 pb-2">Standby Upload Queue</h3>
          <div class="space-y-3">
            <div class="p-3.5 rounded-lg bg-stone-800/40 border border-white/5 space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span class="font-medium text-stone-200">Lecture_15_Micro_Frontends_and_Shared_Contracts.mp4</span>
                <span class="font-mono text-purple-400 font-bold">45% [Chunk 9/20 • 2.4 MB/s]</span>
              </div>
              <div class="w-full bg-stone-950 h-2 rounded-full overflow-hidden">
                <div class="bg-gradient-to-r from-purple-500 to-indigo-500 h-full rounded-full" style="width: 45%"></div>
              </div>
              <div class="flex items-center justify-between text-[11px] text-stone-400 font-mono">
                <span>Target: Bunny Stream Library 763761</span>
                <span>TUS Byte Offset: 145,280,000 / 322,840,120</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  renderStudio() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">AI Subtitle Studio (Local Faster-Whisper on RTX 5080)</h2>
            <p class="text-xs text-stone-400">High-precision local neural inference, interactive WebVTT cue timing adjustment, and direct CDN track sync.</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-1 rounded bg-purple-500/20 text-purple-300 text-xs font-mono border border-purple-500/30">
              NVIDIA RTX 5080 • 12.4 GB VRAM Free
            </span>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <!-- Video Player Simulation & Waveform -->
          <div class="lg:col-span-2 space-y-4">
            <div class="aspect-video bg-black rounded-xl border border-white/10 flex flex-col items-center justify-center relative overflow-hidden group">
              <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20"></div>
              <div class="text-center z-10 space-y-2">
                <div class="w-14 h-14 rounded-full bg-purple-600/80 hover:bg-purple-600 flex items-center justify-center text-white cursor-pointer transition mx-auto shadow-lg shadow-purple-900/40">
                  ${icons.play}
                </div>
                <div class="text-xs text-stone-300 font-medium">Lecture 14: Streaming SSR and Forensic Anti-Piracy Watermarking</div>
                <div class="text-[10px] text-stone-500 font-mono">00:04:12 / 00:19:05 • 1080p 60fps</div>
              </div>
              <!-- Floating dynamic watermark preview -->
              <div class="absolute bottom-12 right-6 px-3 py-1 rounded bg-black/60 border border-white/10 text-[10px] font-mono text-purple-300">
                EDCLIPSE@founder (Forensic Hash: a9f810b)
              </div>
            </div>

            <!-- Waveform Bar -->
            <div class="p-3.5 rounded-xl border border-white/10 bg-stone-900/50 space-y-2">
              <div class="flex items-center justify-between text-xs text-stone-400">
                <span class="flex items-center gap-1.5">${icons.activity} Audio Waveform (16kHz Mono Float32)</span>
                <span class="font-mono text-stone-300">00:04:12.450</span>
              </div>
              <div class="h-10 bg-stone-950 rounded-lg flex items-center justify-between px-2 gap-0.5 overflow-hidden">
                ${Array.from({ length: 70 }).map((_, i) => {
                  const h = Math.sin(i * 0.3) * 60 + 30;
                  return `<div class="w-1 bg-purple-500/70 rounded-full" style="height: ${Math.max(10, Math.min(36, h))}%"></div>`;
                }).join('')}
              </div>
            </div>
          </div>

          <!-- WebVTT Cues Editor Pane -->
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 flex flex-col h-[520px]">
            <div class="flex items-center justify-between border-b border-white/5 pb-3 mb-3">
              <h3 class="text-xs font-semibold text-stone-200">WebVTT Cues (English)</h3>
              <div class="flex gap-1.5">
                <button onclick="alert('Simulation: Exporting WebVTT track')" class="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[10px] font-mono text-stone-300 transition">.VTT</button>
                <button onclick="alert('Simulation: Exporting SRT track')" class="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[10px] font-mono text-stone-300 transition">.SRT</button>
              </div>
            </div>

            <div class="flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
              <div class="p-2.5 rounded-lg bg-purple-950/40 border border-purple-500/30 space-y-1">
                <div class="flex justify-between text-[10px] font-mono text-purple-400">
                  <span>00:04:10.000 -> 00:04:14.200</span>
                  <span class="text-emerald-400 font-semibold">Active Cue</span>
                </div>
                <div class="text-stone-100 font-sans">and here we dynamically inject the forensic canvas overlay using HMAC SHA-256 tokens directly into the video pipeline...</div>
              </div>
              <div class="p-2.5 rounded-lg bg-stone-800/30 border border-white/5 space-y-1">
                <div class="flex justify-between text-[10px] font-mono text-stone-400">
                  <span>00:04:14.250 -> 00:04:18.500</span>
                  <span>Cue 43</span>
                </div>
                <div class="text-stone-300 font-sans">This ensures that any unauthorized screen capture immediately embeds the student's authenticated session identity.</div>
              </div>
              <div class="p-2.5 rounded-lg bg-stone-800/30 border border-white/5 space-y-1">
                <div class="flex justify-between text-[10px] font-mono text-stone-400">
                  <span>00:04:18.550 -> 00:04:22.800</span>
                  <span>Cue 44</span>
                </div>
                <div class="text-stone-300 font-sans">Notice how CTranslate2 processes this audio frame in under 42 milliseconds on the RTX 5080 tensor cores.</div>
              </div>
            </div>

            <div class="pt-3 border-t border-white/5 flex items-center justify-between">
              <span class="text-[10px] text-stone-500 font-mono">184 cues total</span>
              <button onclick="alert('Simulation: Saving subtitle track to Bunny Stream CDN')" class="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium transition">
                Sync to Bunny CDN
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }
};
