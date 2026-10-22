// Views 8 to 14 for Edclipse Desktop Prototype
const icons = require('./icons');
const mockData = require('./mockData');

module.exports = {
  renderQueue() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Subtitle Batch Queue (Workstation Local Inference)</h2>
            <p class="text-xs text-stone-400">Sequential and multi-file batch neural transcription queue running strictly on local hardware.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="alert('Simulation: Pausing queue')" class="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 border border-white/10 transition flex items-center gap-1.5">${icons.pause} Pause All</button>
            <button onclick="alert('Simulation: Resuming queue')" class="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs text-white font-medium transition flex items-center gap-1.5">${icons.play} Resume All</button>
          </div>
        </div>

        <div class="space-y-3">
          ${mockData.subtitleQueue.map(job => `
            <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
              <div class="flex items-start justify-between">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-xs font-mono text-purple-400 font-semibold">${job.id}</span>
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono ${
                      job.stage === 'TRANSCRIBING' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' :
                      job.stage === 'COMPLETED' ? 'bg-emerald-500/20 text-emerald-400' :
                      job.stage === 'REVIEWING' ? 'bg-blue-500/20 text-blue-300' : 'bg-stone-800 text-stone-400'
                    }">${job.stage}</span>
                  </div>
                  <h3 class="text-sm font-bold text-stone-100 mt-1">${job.lectureTitle}</h3>
                  <div class="text-xs text-stone-400">${job.courseTitle} • ${job.sectionTitle}</div>
                </div>
                <div class="text-right text-xs font-mono">
                  <span class="text-stone-300">${Math.floor(job.videoDuration/60)}m ${job.videoDuration%60}s</span>
                  <div class="text-[10px] text-stone-500">Model: ${job.model} • ${job.device.toUpperCase()}</div>
                </div>
              </div>

              <!-- Progress bar -->
              <div class="w-full bg-stone-950 h-2 rounded-full overflow-hidden">
                <div class="h-full rounded-full transition-all duration-300 ${job.stage === 'COMPLETED' ? 'bg-emerald-500' : 'bg-purple-500'}" style="width: ${job.progressPct}%"></div>
              </div>

              <div class="flex items-center justify-between text-xs text-stone-400">
                <span class="font-mono text-[11px] truncate max-w-xl text-stone-400">
                  ${job.latestSnippet}
                </span>
                <div class="flex gap-2">
                  <button onclick="switchView('studio')" class="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs transition">Open in Studio</button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  renderModels() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">AI Model Manager (Faster-Whisper / CTranslate2)</h2>
            <p class="text-xs text-stone-400">Manage locally downloaded neural transcription weights. Pre-converted float16 & int8 models for RTX 5080.</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-mono text-stone-400">Storage Dir: <code class="text-purple-300">~/.edclipse/models/</code></span>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          ${mockData.models.map(m => `
            <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 space-y-3 flex flex-col justify-between">
              <div>
                <div class="flex items-center justify-between">
                  <span class="text-base font-bold font-mono text-purple-300">${m.name}</span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-mono ${m.is_installed ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-stone-800 text-stone-500'}">
                    ${m.is_installed ? 'INSTALLED' : 'NOT DOWNLOADED'}
                  </span>
                </div>
                <p class="text-xs text-stone-400 mt-2">${m.description}</p>
                <div class="grid grid-cols-2 gap-2 text-[11px] font-mono text-stone-400 border-t border-white/5 mt-3 pt-2">
                  <div>Size: <strong class="text-stone-200">${m.actual_size_mb} MB</strong></div>
                  <div>VRAM Req: <strong class="text-stone-200">${m.vram_req_mb} MB</strong></div>
                  <div>Speed: <strong class="text-purple-300">${m.speed}</strong></div>
                  <div>Quantization: <strong class="text-stone-200">int8_float16</strong></div>
                </div>
              </div>

              <div class="pt-3 border-t border-white/5 flex items-center justify-between">
                ${m.is_installed ? `
                  <span class="text-[10px] text-emerald-400 font-medium">Ready for inference</span>
                  <button onclick="alert('Simulation: Model ${m.name} is verified ready')" class="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 transition">Inspect</button>
                ` : `
                  <span class="text-[10px] text-stone-500">Available on HuggingFace</span>
                  <button onclick="alert('Simulation: Downloading ${m.name} weights into local directory...')" class="px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-500 text-xs text-white transition flex items-center gap-1">${icons.download} Download</button>
                `}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  renderHistory() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Transcription History Ledger</h2>
            <p class="text-xs text-stone-400">Permanent record of completed neural transcription jobs with duration benchmarks.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="alert('Simulation: Exporting history CSV')" class="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 border border-white/10 transition">Export History</button>
          </div>
        </div>

        <div class="border border-white/10 rounded-xl overflow-hidden bg-stone-900/40">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950/80 text-stone-400 uppercase tracking-wider text-[10px] border-b border-white/10">
              <tr>
                <th class="py-2.5 px-4">Lecture Video</th>
                <th class="py-2.5 px-4">Model Used</th>
                <th class="py-2.5 px-4">Device</th>
                <th class="py-2.5 px-4">Audio Duration</th>
                <th class="py-2.5 px-4">Inference Time</th>
                <th class="py-2.5 px-4">Cues Count</th>
                <th class="py-2.5 px-4 text-right">Formats</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5 font-mono text-[11px]">
              <tr class="hover:bg-white/[0.02] h-10">
                <td class="py-2 px-4 font-sans text-stone-200">01_Edge_Runtime_Intro.mp4</td>
                <td class="py-2 px-4 text-purple-400">small</td>
                <td class="py-2 px-4 text-emerald-400 font-bold">CUDA (RTX 5080)</td>
                <td class="py-2 px-4 text-stone-300">12m 45s</td>
                <td class="py-2 px-4 text-stone-300">18.2s (42x)</td>
                <td class="py-2 px-4 text-stone-400">142 cues</td>
                <td class="py-2 px-4 text-right"><span class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px]">VTT / SRT</span></td>
              </tr>
              <tr class="hover:bg-white/[0.02] h-10">
                <td class="py-2 px-4 font-sans text-stone-200">02_Pessimistic_Locking.mp4</td>
                <td class="py-2 px-4 text-purple-400">small</td>
                <td class="py-2 px-4 text-emerald-400 font-bold">CUDA (RTX 5080)</td>
                <td class="py-2 px-4 text-stone-300">18m 20s</td>
                <td class="py-2 px-4 text-stone-300">26.1s (42x)</td>
                <td class="py-2 px-4 text-stone-400">198 cues</td>
                <td class="py-2 px-4 text-right"><span class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px]">VTT / SRT</span></td>
              </tr>
              <tr class="hover:bg-white/[0.02] h-10">
                <td class="py-2 px-4 font-sans text-stone-200">03_PyTorch_CUDA_Kernels.mp4</td>
                <td class="py-2 px-4 text-purple-400">small</td>
                <td class="py-2 px-4 text-emerald-400 font-bold">CUDA (RTX 5080)</td>
                <td class="py-2 px-4 text-stone-300">24m 10s</td>
                <td class="py-2 px-4 text-stone-300">34.5s (42x)</td>
                <td class="py-2 px-4 text-stone-400">260 cues</td>
                <td class="py-2 px-4 text-right"><span class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px]">VTT / SRT</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderSupport() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-lg font-bold">Staff Support Desk (Phase 2.2 Foundation)</h2>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">READ-ONLY FOUNDATION</span>
            </div>
            <p class="text-xs text-stone-400">Real-time support ticket escalations under the single-active-ticket invariant. Privileged replies delegate to Web Admin.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="launchWebAdminBridge('support')" class="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium text-white transition flex items-center gap-1.5 shadow-sm">
              ${icons.externalLink} Launch Web Support Console
            </button>
          </div>
        </div>

        <div class="border border-white/10 rounded-xl overflow-hidden bg-stone-900/40">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950/80 text-stone-400 uppercase tracking-wider text-[10px] border-b border-white/10">
              <tr>
                <th class="py-2.5 px-4">Ticket ID</th>
                <th class="py-2.5 px-4">Student</th>
                <th class="py-2.5 px-4">Category</th>
                <th class="py-2.5 px-4">Subject</th>
                <th class="py-2.5 px-4">Priority</th>
                <th class="py-2.5 px-4">SLA Time</th>
                <th class="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5 font-mono text-[11px]">
              ${mockData.supportTickets.map(t => `
                <tr class="hover:bg-white/[0.02] h-10">
                  <td class="py-2 px-4 text-purple-400 font-semibold">${t.id}</td>
                  <td class="py-2 px-4 font-sans text-stone-200">${t.studentName}</td>
                  <td class="py-2 px-4"><span class="px-1.5 py-0.5 rounded bg-stone-800 text-stone-300 text-[10px]">${t.category}</span></td>
                  <td class="py-2 px-4 font-sans text-stone-300 truncate max-w-xs">${t.subject}</td>
                  <td class="py-2 px-4"><span class="px-2 py-0.5 rounded-full ${
                    t.priority === 'CRITICAL' ? 'bg-rose-500/20 text-rose-300' :
                    t.priority === 'HIGH' ? 'bg-amber-500/20 text-amber-300' : 'bg-stone-800 text-stone-400'
                  } text-[10px]">${t.priority}</span></td>
                  <td class="py-2 px-4 font-semibold ${t.priority === 'CRITICAL' ? 'text-rose-400 animate-pulse' : 'text-stone-300'}">${t.slaTimeRemaining}</td>
                  <td class="py-2 px-4 text-right"><span class="px-2 py-0.5 rounded bg-stone-800 text-stone-300 text-[10px]">${t.status}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderPayments() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-lg font-bold">Payments & Financial Ledger (Phase 2.4 Foundation)</h2>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">READ-ONLY FOUNDATION</span>
            </div>
            <p class="text-xs text-stone-400">DEC-020 36–40px high-density ledger bound to authoritative regional currencies (PKR, INR, USD).</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="launchWebAdminBridge('payments')" class="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium text-white transition flex items-center gap-1.5 shadow-sm">
              ${icons.externalLink} Launch Web Payments Console
            </button>
          </div>
        </div>

        <div class="border border-white/10 rounded-xl overflow-hidden bg-stone-900/40">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950/80 text-stone-400 uppercase tracking-wider text-[10px] border-b border-white/10">
              <tr>
                <th class="py-2.5 px-4">Order ID</th>
                <th class="py-2.5 px-4">Amount</th>
                <th class="py-2.5 px-4">Payment Method</th>
                <th class="py-2.5 px-4">Student (Masked)</th>
                <th class="py-2.5 px-4">Date & Time</th>
                <th class="py-2.5 px-4">Proof</th>
                <th class="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5 font-mono text-[11px]">
              ${mockData.payments.map(p => `
                <tr class="hover:bg-white/[0.02] h-10">
                  <td class="py-2 px-4 text-purple-400 font-semibold">${p.id}</td>
                  <td class="py-2 px-4 text-stone-100 font-bold">${p.amountFormatted}</td>
                  <td class="py-2 px-4 font-sans text-stone-300">${p.method}</td>
                  <td class="py-2 px-4 text-stone-400">${p.studentMasked}</td>
                  <td class="py-2 px-4 text-stone-400">${p.date}</td>
                  <td class="py-2 px-4">${p.proofAttached ? '<span class="text-emerald-400 font-sans">✓ Attached</span>' : '<span class="text-stone-600">None</span>'}</td>
                  <td class="py-2 px-4 text-right">
                    <span class="px-2 py-0.5 rounded-full ${
                      p.status === 'COMPLETED' ? 'bg-emerald-500/20 text-emerald-400' :
                      p.status === 'PENDING_VERIFICATION' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-rose-500/20 text-rose-400'
                    } text-[10px]">${p.status}</span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderBankAccounts() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 class="text-lg font-bold">Approved Deposit Bank Accounts (Phase 2.4 Foundation)</h2>
            <p class="text-xs text-stone-400">Institutional receiving bank accounts displayed to students during manual wire transfer checkout.</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-mono text-stone-400">Strictly Read-Only on Desktop</span>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          ${mockData.bankAccounts.map(b => `
            <div class="p-4 rounded-xl border border-white/10 bg-stone-900/50 space-y-3">
              <div class="flex items-center justify-between">
                <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">${b.currency}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-400">${b.status}</span>
              </div>
              <div>
                <h3 class="text-sm font-bold text-stone-100">${b.bankName}</h3>
                <div class="text-xs text-stone-400 mt-0.5">${b.accountTitle}</div>
              </div>
              <div class="space-y-1 text-xs font-mono text-stone-300 border-t border-white/5 pt-2">
                <div>Account: <strong class="text-stone-100">${b.accountNumber}</strong></div>
                ${b.iban ? `<div>IBAN: <strong class="text-stone-100">${b.iban}</strong></div>` : ''}
                ${b.ifsc ? `<div>IFSC: <strong class="text-stone-100">${b.ifsc}</strong></div>` : ''}
                ${b.routingNumber ? `<div>Routing: <strong class="text-stone-100">${b.routingNumber}</strong></div>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  renderAccessMatrix() {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-lg font-bold">Staff Access Matrix & Remote Devices (Phase 2.6 Native Console)</h2>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">NATIVE CONSOLE</span>
            </div>
            <p class="text-xs text-stone-400">Audited staff roster, RBAC 4.0 capability evaluation, and remote workstation session inspector.</p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="launchWebAdminBridge('access-matrix')" class="px-3.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 border border-white/10 transition flex items-center gap-1.5">
              ${icons.externalLink} Modify Roles in Web Admin
            </button>
          </div>
        </div>

        <div class="border border-white/10 rounded-xl overflow-hidden bg-stone-900/40">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-950/80 text-stone-400 uppercase tracking-wider text-[10px] border-b border-white/10">
              <tr>
                <th class="py-2.5 px-4">Staff Member</th>
                <th class="py-2.5 px-4">Role Designation</th>
                <th class="py-2.5 px-4">Masked Email</th>
                <th class="py-2.5 px-4">Enrolled Devices</th>
                <th class="py-2.5 px-4">Temporary Grants</th>
                <th class="py-2.5 px-4 text-right">Standing</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-white/5 font-mono text-[11px]">
              ${mockData.accessMatrixStaff.map(s => `
                <tr class="hover:bg-white/[0.02] h-10">
                  <td class="py-2 px-4 font-sans text-stone-200 font-medium">${s.name}</td>
                  <td class="py-2 px-4"><span class="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px]">${s.role}</span></td>
                  <td class="py-2 px-4 text-stone-400">${s.emailMasked}</td>
                  <td class="py-2 px-4 text-stone-300">${s.devicesCount} active workstation(s)</td>
                  <td class="py-2 px-4 text-stone-400">${s.temporaryGrants} active</td>
                  <td class="py-2 px-4 text-right"><span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[10px]">${s.standing}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }
};
