// Views 15 to 21 and overlays for Edclipse Desktop Prototype
const icons = require('./icons');
const mockData = require('./mockData');

module.exports = {
  renderAudit() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-lg font-bold">Security Audit Log Explorer (Phase 2.7 Native Console)</h2>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">NATIVE CONSOLE</span>
            </div>
            <p class="text-xs text-stone-400">Forensic administrative event stream with automated credential scrubbing and student PII masking.</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> Streaming /api/desktop/admin/audit-logs
            </span>
          </div>
        </div>

        <div class="border border-white/10 rounded-xl overflow-hidden bg-stone-900/40">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950/80 text-stone-400 uppercase tracking-wider text-[10px] border-b border-white/10">
              <tr>
                <th class="py-2.5 px-4">Event ID</th>
                <th class="py-2.5 px-4">Action</th>
                <th class="py-2.5 px-4">Actor</th>
                <th class="py-2.5 px-4">Target Resource</th>
                <th class="py-2.5 px-4">Timestamp</th>
                <th class="py-2.5 px-4">Redacted State Diff</th>
                <th class="py-2.5 px-4 text-right">Severity</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5 font-mono text-[11px]">
              ${mockData.auditLogs.map(a => `
                <tr class="hover:bg-white/[0.02] h-10">
                  <td class="py-2 px-4 text-purple-400 font-semibold">${a.id}</td>
                  <td class="py-2 px-4 font-sans font-medium text-stone-200">${a.action}</td>
                  <td class="py-2 px-4 font-sans text-stone-300">${a.actorMasked}</td>
                  <td class="py-2 px-4 text-stone-400">${a.target}</td>
                  <td class="py-2 px-4 text-stone-400">${a.timestamp}</td>
                  <td class="py-2 px-4 text-stone-300 font-sans truncate max-w-xs">${a.redactedDiff}</td>
                  <td class="py-2 px-4 text-right">
                    <span class="px-2 py-0.5 rounded text-[10px] ${a.severity === 'WARNING' ? 'bg-amber-500/20 text-amber-300' : 'bg-stone-800 text-stone-400'}">${a.severity}</span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderStudents() {
    return `
      <div class="space-y-4">
        <!-- Proposal Notice Banner -->
        <div class="p-4 rounded-xl border border-amber-500/30 bg-amber-950/20 text-amber-200 flex items-start gap-3">
          <span class="text-amber-400 mt-0.5 text-base">${icons.alertTriangle}</span>
          <div>
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold uppercase tracking-wider text-amber-400">STAGE 1 DESIGN PROPOSAL — PLANNED VIEW</span>
              <span class="px-2 py-0.2 rounded text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/30">PROPOSED ONLY</span>
            </div>
            <p class="text-xs text-amber-200/90 mt-1">
              <code>StudentsView.tsx</code> is a <strong>proposed native desktop view</strong> for future administrative convenience.
              In accordance with Stage 1 Founder Authorization, no production files have been created in <code>apps/edclipse-desktop/src/views/</code>, and zero backend contracts have been expanded.
            </p>
          </div>
        </div>

        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Student Directory & Enrollment Inspector (Proposed Design)</h2>
            <p class="text-xs text-stone-400">High-density lookup of verified student residency (PK/IN/GLOBAL), allowance quotas, wallet balances, and active courses.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="launchWebAdminBridge('users')" class="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium text-white transition flex items-center gap-1.5 shadow-sm">
              ${icons.externalLink} Manage Users in Web Admin
            </button>
          </div>
        </div>

        <div class="border border-white/10 rounded-xl overflow-hidden bg-stone-900/40">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950/80 text-stone-400 uppercase tracking-wider text-[10px] border-b border-white/10">
              <tr>
                <th class="py-2.5 px-4">Student Name</th>
                <th class="py-2.5 px-4">Residency</th>
                <th class="py-2.5 px-4">Membership Tier</th>
                <th class="py-2.5 px-4">30-Day Allowance</th>
                <th class="py-2.5 px-4">Wallet Balance</th>
                <th class="py-2.5 px-4">Enrolled Courses</th>
                <th class="py-2.5 px-4 text-right">Account Standing</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5 font-mono text-[11px]">
              ${mockData.studentsProposed.map(s => `
                <tr class="hover:bg-white/[0.02] h-10">
                  <td class="py-2 px-4 font-sans text-stone-200 font-medium">
                    ${s.name} <span class="text-stone-500 text-[10px]">(${s.emailMasked})</span>
                  </td>
                  <td class="py-2 px-4"><span class="px-1.5 py-0.5 rounded font-bold ${s.residency === 'PK' ? 'bg-emerald-500/20 text-emerald-400' : s.residency === 'IN' ? 'bg-orange-500/20 text-orange-400' : 'bg-blue-500/20 text-blue-400'} text-[10px]">${s.residency}</span></td>
                  <td class="py-2 px-4"><span class="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px]">${s.tier}</span></td>
                  <td class="py-2 px-4 text-stone-300 font-sans">${s.allowanceRemaining}</td>
                  <td class="py-2 px-4 text-stone-100 font-bold">${s.walletBalance}</td>
                  <td class="py-2 px-4 text-stone-300">${s.enrolledCoursesCount} course(s)</td>
                  <td class="py-2 px-4 text-right">
                    <span class="px-2 py-0.5 rounded text-[10px] ${s.standing === 'ACTIVE' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-300'}">${s.standing}</span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderHealth() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">System Health & Telemetry Bridge</h2>
            <p class="text-xs text-stone-400">Desktop connectivity watchdog and single-click SSO launch bridge to Web Admin Health Console.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="launchWebAdminBridge('health')" class="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium text-white transition flex items-center gap-1.5 shadow-sm">
              ${icons.externalLink} Launch Web Diagnostics
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50">
            <div class="flex items-center justify-between text-xs text-stone-400">
              <span>PostgreSQL 16 Engine</span>
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            </div>
            <div class="text-lg font-bold font-mono text-emerald-400 mt-2">CONNECTED</div>
            <div class="text-[11px] text-stone-500 mt-1">Pool: 24 active / 100 max</div>
          </div>
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50">
            <div class="flex items-center justify-between text-xs text-stone-400">
              <span>Bunny Stream CDN</span>
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            </div>
            <div class="text-lg font-bold font-mono text-emerald-400 mt-2">OPERATIONAL</div>
            <div class="text-[11px] text-stone-500 mt-1">Library 763761 • Low Latency</div>
          </div>
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50">
            <div class="flex items-center justify-between text-xs text-stone-400">
              <span>60s Fail-Closed Watchdog</span>
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            </div>
            <div class="text-lg font-bold font-mono text-purple-400 mt-2">ACTIVE</div>
            <div class="text-[11px] text-stone-500 mt-1">Heartbeat: 42s remaining</div>
          </div>
          <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50">
            <div class="flex items-center justify-between text-xs text-stone-400">
              <span>Real-Time SSE Telemetry</span>
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            </div>
            <div class="text-lg font-bold font-mono text-emerald-400 mt-2">STREAMING</div>
            <div class="text-[11px] text-stone-500 mt-1">Latency: &lt; 0.05 ms</div>
          </div>
        </div>
      </div>
    `;
  },

  renderAuth() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Staff Authentication & Device Enrollment</h2>
            <p class="text-xs text-stone-400">OAuth 2.0 PKCE browser loopback authentication. Passwords are never collected inside the desktop application.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="simulateRevocation()" class="px-3 py-1.5 rounded-lg bg-rose-900/40 hover:bg-rose-900/70 text-rose-300 border border-rose-500/30 text-xs transition">
              Simulate Remote Revocation
            </button>
            <button onclick="simulateExpiredSession()" class="px-3 py-1.5 rounded-lg bg-amber-900/40 hover:bg-amber-900/70 text-amber-300 border border-amber-500/30 text-xs transition">
              Simulate Expired Token
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-4">
            <h3 class="text-sm font-semibold border-b border-white/5 pb-2">Active Workstation Credentials</h3>
            <div class="space-y-2 text-xs font-mono">
              <div class="flex justify-between py-1 border-b border-white/5">
                <span class="text-stone-400">Authenticated Staff:</span>
                <span class="text-stone-200 font-bold font-sans">${mockData.session.user.displayName}</span>
              </div>
              <div class="flex justify-between py-1 border-b border-white/5">
                <span class="text-stone-400">Assigned Role:</span>
                <span class="text-purple-400 font-bold">${mockData.session.user.role}</span>
              </div>
              <div class="flex justify-between py-1 border-b border-white/5">
                <span class="text-stone-400">Device Hardware ID:</span>
                <span class="text-stone-300">${mockData.session.device.deviceId}</span>
              </div>
              <div class="flex justify-between py-1 border-b border-white/5">
                <span class="text-stone-400">Workstation Station:</span>
                <span class="text-stone-300">${mockData.session.device.deviceName}</span>
              </div>
              <div class="flex justify-between py-1 border-b border-white/5">
                <span class="text-stone-400">Token Expiration:</span>
                <span class="text-emerald-400 font-bold">${mockData.session.sessionExpiresIn}</span>
              </div>
            </div>
            <div class="pt-2 flex justify-end">
              <button onclick="alert('Simulation: Terminating active session')" class="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-rose-400 transition">
                Sign Out Workstation
              </button>
            </div>
          </div>

          <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
            <h3 class="text-sm font-semibold border-b border-white/5 pb-2">Security Invariants & Guarantees</h3>
            <ul class="space-y-2 text-xs text-stone-300 list-disc list-inside">
              <li><strong>Zero Password Entry:</strong> Delegated entirely to system browser via PKCE.</li>
              <li><strong>60s Watchdog:</strong> Periodic revalidation against <code>/api/desktop/me</code>.</li>
              <li><strong>Sub-Millisecond Revocation:</strong> Instant lock via SSE telemetry stream.</li>
              <li><strong>Zero Cloud AI Charges:</strong> Transcription runs 100% on local GPU hardware.</li>
            </ul>
          </div>
        </div>
      </div>
    `;
  },

  renderHardware() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Hardware Acceleration & NVIDIA RTX 5080 Monitor</h2>
            <p class="text-xs text-stone-400">Live GPU telemetry, CUDA runtime diagnostics, and CTranslate2 tensor core health.</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-mono">
              CUDA 12.4 Verified
            </span>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
            <h3 class="text-sm font-semibold border-b border-white/5 pb-2">GPU Specifications</h3>
            <div class="space-y-2 text-xs font-mono">
              <div>Name: <strong class="text-purple-300 font-sans">${mockData.hardware.gpu_name}</strong></div>
              <div>Driver: <strong class="text-stone-200">${mockData.hardware.gpu_driver_version}</strong></div>
              <div>CUDA Version: <strong class="text-stone-200">${mockData.hardware.gpu_cuda_version}</strong></div>
              <div>Total VRAM: <strong class="text-stone-200">16,384 MB (16 GB)</strong></div>
              <div>Free VRAM: <strong class="text-emerald-400 font-bold">12,450 MB</strong></div>
            </div>
          </div>

          <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
            <h3 class="text-sm font-semibold border-b border-white/5 pb-2">Host CPU & Python Environment</h3>
            <div class="space-y-2 text-xs font-mono">
              <div>CPU: <strong class="text-stone-200 font-sans">${mockData.hardware.cpu_model}</strong></div>
              <div>Logical Cores: <strong class="text-stone-200">${mockData.hardware.cpu_logical_cores}</strong></div>
              <div>Python: <strong class="text-stone-200">${mockData.hardware.python_version}</strong></div>
              <div>CTranslate2: <strong class="text-purple-300 font-bold">${mockData.hardware.ctranslate2_version}</strong></div>
            </div>
          </div>

          <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
            <h3 class="text-sm font-semibold border-b border-white/5 pb-2">Supported Quantization Types</h3>
            <div class="flex flex-wrap gap-1.5">
              ${mockData.hardware.supported_cuda_types.map(t => `
                <span class="px-2 py-1 rounded bg-purple-950/50 text-purple-300 border border-purple-500/30 text-[10px] font-mono">${t}</span>
              `).join('')}
            </div>
            <p class="text-[11px] text-stone-400 mt-2">Optimized for int8_float16 hybrid tensor cores yielding 42x real-time inference speed.</p>
          </div>
        </div>
      </div>
    `;
  },

  renderSettings() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Workstation Configuration & Settings</h2>
            <p class="text-xs text-stone-400">Local preferences, theme persistence, server target URL, and neural compute parameters.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="alert('Simulation: Settings saved')" class="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium text-white transition">Save Changes</button>
          </div>
        </div>

        <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-4 max-w-2xl">
          <div class="space-y-1">
            <label class="text-xs font-semibold text-stone-200">Default Neural Model</label>
            <select class="w-full bg-stone-950 border border-white/10 rounded-lg p-2 text-xs font-mono text-stone-200">
              <option selected>small (485 MB • 4x speed • Recommended Daily Driver)</option>
              <option>base (145 MB • 7x speed)</option>
              <option>tiny (75 MB • 10x speed)</option>
              <option>medium (1.5 GB • 2x speed)</option>
            </select>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-semibold text-stone-200">Compute Device</label>
            <select class="w-full bg-stone-950 border border-white/10 rounded-lg p-2 text-xs font-mono text-stone-200">
              <option selected>cuda (NVIDIA GeForce RTX 5080)</option>
              <option>auto (Automatic Hardware Detection)</option>
              <option>cpu (Fallback CPU Threads)</option>
            </select>
          </div>

          <div class="space-y-1">
            <label class="text-xs font-semibold text-stone-200">Default Subtitle Export Format</label>
            <div class="flex gap-4 text-xs font-mono text-stone-300 pt-1">
              <label class="flex items-center gap-1.5"><input type="radio" name="format" checked class="accent-purple-600"> WebVTT (.vtt)</label>
              <label class="flex items-center gap-1.5"><input type="radio" name="format" class="accent-purple-600"> SubRip (.srt)</label>
            </div>
          </div>

          <div class="space-y-1 pt-2 border-t border-white/5">
            <label class="text-xs font-semibold text-stone-200">Server Target URL</label>
            <input type="text" value="http://localhost:3000" class="w-full bg-stone-950 border border-white/10 rounded-lg p-2 text-xs font-mono text-stone-300" />
            <p class="text-[10px] text-stone-500">For production target, configure HTTPS domain with authorized origin cert.</p>
          </div>
        </div>
      </div>
    `;
  },

  renderAbout() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">About Edclipse Desktop Control Center</h2>
            <p class="text-xs text-stone-400">System diagnostics, native version build details, and roadmap milestones.</p>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
            <div class="flex items-center gap-3 border-b border-white/5 pb-3">
              ${icons.logo}
              <div>
                <h3 class="text-base font-bold text-stone-100">Edclipse Desktop Control Center</h3>
                <div class="text-xs text-purple-400 font-mono">Version 1.2.3 • Native Release</div>
              </div>
            </div>
            <div class="space-y-1.5 text-xs text-stone-300 font-mono">
              <div>Core: Tauri 2.0.0 (Rust 1.80)</div>
              <div>Frontend: React 19.0.0 + TypeScript 5.7.3 + Vite 6.2.0</div>
              <div>Local AI: Faster-Whisper + CTranslate2 4.8.3</div>
              <div>Target Hardware: NVIDIA GeForce RTX 5080 (16GB)</div>
              <div>Design Identity: Sovereign Amethyst (Phase 2.8)</div>
            </div>
          </div>

          <div class="p-5 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
            <h3 class="text-sm font-semibold border-b border-white/5 pb-2">Milestone Progress & Roadmap</h3>
            <div class="space-y-2 text-xs">
              <div class="flex items-center justify-between text-stone-300">
                <span>Phase 2.1 — Admin SSO Quick Bridge</span>
                <span class="text-emerald-400 font-mono">MERGED</span>
              </div>
              <div class="flex items-center justify-between text-stone-300">
                <span>Phase 2.4 — Native Payments & Bank Accounts</span>
                <span class="text-emerald-400 font-mono">MERGED</span>
              </div>
              <div class="flex items-center justify-between text-stone-300">
                <span>Phase 2.5 — Real-Time Telemetry & Watchdog</span>
                <span class="text-emerald-400 font-mono">MERGED</span>
              </div>
              <div class="flex items-center justify-between text-stone-300">
                <span>Phase 2.6 — Staff Access Matrix</span>
                <span class="text-emerald-400 font-mono">MERGED</span>
              </div>
              <div class="flex items-center justify-between text-stone-300">
                <span>Phase 2.7 — Security Forensic Audit Explorer</span>
                <span class="text-emerald-400 font-mono">MERGED</span>
              </div>
              <div class="flex items-center justify-between text-stone-300 font-semibold text-purple-300">
                <span>Phase 2.8 Batch 6 — Sovereign Amethyst Desktop UI</span>
                <span class="text-purple-400 font-mono">ACTIVE (STAGE 1)</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  renderPermissionDenied() {
    return `
      <div class="p-12 rounded-2xl border border-white/10 bg-stone-900/40 text-center max-w-lg mx-auto space-y-4 my-12">
        <div class="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto border border-rose-500/30">
          ${icons.lock}
        </div>
        <h3 class="text-lg font-bold text-stone-100">Access Restricted by Platform Policy</h3>
        <p class="text-xs text-stone-400">
          Your current desktop session role (<code>CONTENT_CREATOR</code>) lacks the required <code>commerce.payments.view</code> capability to inspect financial ledgers.
        </p>
        <div class="p-3 rounded-lg bg-stone-950 font-mono text-[11px] text-stone-400 border border-white/5">
          Fail-Closed Invariant: Zero financial rows or ledger records are transmitted over Tauri IPC.
        </div>
        <div class="pt-2">
          <button onclick="switchView('overview')" class="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium transition">
            Return to Dashboard
          </button>
        </div>
      </div>
    `;
  },

  renderLockedWelcome() {
    return `
      <div class="fixed inset-0 bg-stone-950/95 backdrop-blur-md z-50 flex items-center justify-center p-6">
        <div class="max-w-md w-full p-8 rounded-2xl border border-rose-500/30 bg-stone-900 space-y-5 text-center shadow-2xl">
          <div class="w-16 h-16 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto border border-rose-500/40">
            ${icons.lock}
          </div>
          <div>
            <h2 class="text-xl font-bold text-stone-100">Workstation Session Locked</h2>
            <p class="text-xs text-stone-400 mt-1">
              Your workstation authorization has been invalidated by the 60-second security watchdog or remote device revocation.
            </p>
          </div>
          <div class="p-3 rounded-lg bg-stone-950 text-left font-mono text-[11px] text-stone-400 border border-white/5 space-y-1">
            <div>Reason: <strong class="text-rose-400">DEVICE_REMOTE_REVOKED</strong></div>
            <div>Action: Local JWT evicted from memory.</div>
            <div>Boundary: Zero filesystem mutations allowed.</div>
          </div>
          <button onclick="dismissLockScreen()" class="w-full py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition">
            Re-Authenticate via Browser (PKCE)
          </button>
        </div>
      </div>
    `;
  }
};
