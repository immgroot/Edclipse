const { icon } = require('./icons');
const data = require('./mockData');

module.exports = {
  renderAudit: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Security Forensic Audit Log Explorer</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/audit</span>
          </h1>
          <p class="text-xs text-stone-400">Immutable administrative actions, sensitive parameter diffs, and security events.</p>
        </div>
        <button class="px-3 py-1.5 rounded-lg bg-surface-dark border border-sovereign-border-dark text-xs text-stone-300 hover:text-white flex items-center gap-1.5">
          ${icon('refresh', 'w-3.5 h-3.5')}
          <span>Export Audit</span>
        </button>
      </div>

      <!-- High-Density Audit Table (DEC-020) -->
      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium font-sans">
              <th class="px-4 py-2">Timestamp</th>
              <th class="px-4 py-2">Actor (Staff)</th>
              <th class="px-4 py-2">Action Type</th>
              <th class="px-4 py-2">Category</th>
              <th class="px-4 py-2">Target Entity</th>
              <th class="px-4 py-2">Client IP</th>
              <th class="px-4 py-2 text-right">Payload Diff</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-sovereign-border-dark font-mono text-[11px]">
            ${data.auditLogs.map(a => `
              <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                <td class="px-4 py-2 text-stone-400">${a.timestamp}</td>
                <td class="px-4 py-2 font-sans font-medium text-stone-200">${a.actor}</td>
                <td class="px-4 py-2 font-bold text-brand-400">${a.action}</td>
                <td class="px-4 py-2 font-sans">
                  <span class="px-2 py-0.5 rounded text-[10px] bg-stone-800 text-stone-300">${a.category}</span>
                </td>
                <td class="px-4 py-2 text-stone-300">${a.target}</td>
                <td class="px-4 py-2 text-stone-400">${a.ip}</td>
                <td class="px-4 py-2 text-right font-sans">
                  <button class="text-brand-400 hover:underline">View JSON Diff</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
    `;
  },

  renderRewards: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Loyalty Rewards & Ambassador Rules</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/rewards</span>
          </h1>
          <p class="text-xs text-stone-400">Student loyalty points accrual rules, redemption catalog, and fulfillment queue.</p>
        </div>
        <button class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
          Add Catalog Item
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div class="p-4 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-2">
          <div class="text-stone-400">Qualified Referral Bonus</div>
          <div class="text-xl font-bold font-mono text-emerald-400">250 Points</div>
          <div class="text-[11px] text-stone-400">Awarded upon invitee first paid order</div>
        </div>
        <div class="p-4 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-2">
          <div class="text-stone-400">Course Completion Token</div>
          <div class="text-xl font-bold font-mono text-brand-400">100 Points</div>
          <div class="text-[11px] text-stone-400">Awarded at 100% video lectures watched</div>
        </div>
        <div class="p-4 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-2">
          <div class="text-stone-400">Daily Study Streak</div>
          <div class="text-xl font-bold font-mono text-amber-400">15 Points</div>
          <div class="text-[11px] text-stone-400">Awarded for 30 consecutive study days</div>
        </div>
      </div>

      <!-- Pending Redemptions Table -->
      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <div class="p-3 border-b border-sovereign-border-dark bg-surface-elevatedDark text-xs font-semibold text-stone-200">
          Pending Reward Redemptions
        </div>
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium">
              <th class="px-4 py-2">Student</th>
              <th class="px-4 py-2">Requested Reward</th>
              <th class="px-4 py-2">Points Cost</th>
              <th class="px-4 py-2">Date</th>
              <th class="px-4 py-2">Status</th>
              <th class="px-4 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-sovereign-border-dark font-mono">
            ${data.rewards.pendingQueue.map(r => `
              <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                <td class="px-4 py-2 font-sans font-medium text-stone-200">${r.student}</td>
                <td class="px-4 py-2 font-sans text-stone-300">${r.reward}</td>
                <td class="px-4 py-2 text-brand-400 font-bold">${r.points} pts</td>
                <td class="px-4 py-2 text-stone-400">${r.date}</td>
                <td class="px-4 py-2 font-sans">
                  <span class="px-2 py-0.5 rounded text-[10px] font-mono ${r.status === 'FULFILLED' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'}">
                    ${r.status}
                  </span>
                </td>
                <td class="px-4 py-2 text-right font-sans">
                  <button class="text-brand-400 hover:underline">Fulfill &rarr;</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
    `;
  },

  renderHealth: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>System Health & Diagnostics</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-emerald-500/10 text-emerald-400 rounded-md border border-emerald-500/20">SYSTEM HEALTHY</span>
          </h1>
          <p class="text-xs text-stone-400">PostgreSQL connection pool, Bunny Stream video API, and cache latency telemetry.</p>
        </div>
        <button onclick="refreshData()" class="px-3 py-1.5 rounded-lg bg-surface-dark border border-sovereign-border-dark text-xs text-stone-300 hover:text-white flex items-center gap-1.5">
          ${icon('refresh', 'w-3.5 h-3.5')}
          <span>Run Probe</span>
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
        <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-3 font-mono">
          <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-2">
            <span class="font-bold text-sm text-stone-200 font-sans">PostgreSQL 16 Connection Pool</span>
            <span class="text-emerald-400 font-semibold">${data.health.dbPool.latency}</span>
          </div>
          <div class="flex justify-between text-stone-300">
            <span>Active Connections:</span>
            <span>${data.health.dbPool.active}</span>
          </div>
          <div class="flex justify-between text-stone-300">
            <span>Idle Pool:</span>
            <span>${data.health.dbPool.idle}</span>
          </div>
          <div class="flex justify-between text-stone-300">
            <span>Max Limit:</span>
            <span>${data.health.dbPool.max}</span>
          </div>
          <div class="text-[11px] text-stone-400 pt-1 border-t border-sovereign-border-dark">${data.health.dbPool.engine}</div>
        </div>

        <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-3 font-mono">
          <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-2">
            <span class="font-bold text-sm text-stone-200 font-sans">Bunny Stream Video CDN</span>
            <span class="text-emerald-400 font-semibold">${data.health.bunnyStream.status}</span>
          </div>
          <div class="flex justify-between text-stone-300">
            <span>Library Collection ID:</span>
            <span>${data.health.bunnyStream.collection}</span>
          </div>
          <div class="flex justify-between text-stone-300">
            <span>API Round-Trip:</span>
            <span>${data.health.bunnyStream.apiLatency}</span>
          </div>
          <div class="flex justify-between text-stone-300">
            <span>Video Storage:</span>
            <span>${data.health.bunnyStream.storageGB}</span>
          </div>
          <div class="text-[11px] text-stone-400 pt-1 border-t border-sovereign-border-dark">Dynamic Watermark Engine: Active</div>
        </div>
      </div>
    </div>
    `;
  },

  renderFeatures: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Feature Flags & Maintenance Mode</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/features</span>
          </h1>
          <p class="text-xs text-stone-400">Dynamic operational toggles, security gates, and platform emergency kill switch.</p>
        </div>
      </div>

      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark divide-y divide-sovereign-border-dark">
        ${data.featureFlags.map(f => `
          <div class="p-4 flex items-center justify-between text-xs">
            <div class="space-y-1 max-w-xl">
              <div class="flex items-center gap-2">
                <span class="font-bold text-stone-200">${f.name}</span>
                <span class="font-mono text-[10px] text-stone-400">(${f.key})</span>
                <span class="px-1.5 py-0.5 rounded text-[10px] bg-brand-500/10 text-brand-400">${f.audit}</span>
              </div>
              <p class="text-stone-400 leading-relaxed">${f.description}</p>
            </div>
            <div>
              <label class="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" ${f.enabled ? 'checked' : ''} class="sr-only peer">
                <div class="w-11 h-6 bg-stone-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-600"></div>
              </label>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
    `;
  },

  renderTrialReviews: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>One-Time Free Trial Review Queue</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-amber-500/10 text-amber-400 rounded-md border border-amber-500/20">SECURITY QUEUE</span>
          </h1>
          <p class="text-xs text-stone-400">Multi-device abuse signals, browser fingerprints, and one-time course trial authorizations.</p>
        </div>
      </div>

      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium font-sans">
              <th class="px-4 py-2">Student</th>
              <th class="px-4 py-2">Abuse Score</th>
              <th class="px-4 py-2">Detection Flags</th>
              <th class="px-4 py-2">Devices Detected</th>
              <th class="px-4 py-2">Attempted Course</th>
              <th class="px-4 py-2">Status</th>
              <th class="px-4 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-sovereign-border-dark font-mono">
            ${data.trialReviews.map(t => `
              <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                <td class="px-4 py-2 font-sans font-medium text-stone-200">
                  <div>${t.studentName}</div>
                  <div class="text-[10px] text-stone-400 font-mono">${t.email}</div>
                </td>
                <td class="px-4 py-2 font-bold ${t.abuseScore > 80 ? 'text-rose-400' : 'text-amber-400'}">${t.abuseScore} / 100</td>
                <td class="px-4 py-2">
                  <div class="flex gap-1">
                    ${t.flags.map(f => `<span class="px-1.5 py-0.5 rounded text-[9px] bg-rose-500/10 text-rose-300 border border-rose-500/20">${f}</span>`).join('')}
                  </div>
                </td>
                <td class="px-4 py-2 text-stone-300">${t.devicesDetected} Devices</td>
                <td class="px-4 py-2 font-sans text-stone-300">${t.courseAttempted}</td>
                <td class="px-4 py-2 font-sans">
                  <span class="px-2 py-0.5 rounded text-[10px] font-mono ${t.status === 'SUSPENDED' ? 'bg-rose-500/10 text-rose-400' : 'bg-amber-500/10 text-amber-400'}">
                    ${t.status}
                  </span>
                </td>
                <td class="px-4 py-2 text-right font-sans space-x-2">
                  <button class="text-emerald-400 hover:underline">Approve</button>
                  <button class="text-rose-400 hover:underline">Suspend</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
    `;
  },

  renderClaimOwner: function() {
    return `
    <div class="max-w-xl mx-auto py-8 space-y-6">
      <div class="p-8 rounded-3xl bg-surface-dark border border-sovereign-border-dark space-y-6 text-center">
        <div class="w-16 h-16 rounded-2xl bg-brand-500/10 border border-brand-500/20 text-brand-400 flex items-center justify-center mx-auto">
          ${icon('claim', 'w-8 h-8')}
        </div>
        <div class="space-y-2">
          <h1 class="text-lg font-bold text-stone-100">
            Emergency Founder Ownership Claim
          </h1>
          <p class="text-xs text-stone-400 leading-relaxed">
            This platform instance has been authoritatively claimed by the registered platform founder. Single Owner Invariant is strictly enforced.
          </p>
        </div>
        <div class="p-4 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark text-xs space-y-2 font-mono text-left">
          <div class="flex justify-between">
            <span class="text-stone-400">Claim Status:</span>
            <span class="text-emerald-400 font-bold">CLAIMED & LOCKED</span>
          </div>
          <div class="flex justify-between">
            <span class="text-stone-400">Protected Founder:</span>
            <span class="text-stone-200">omar.hameed@edclipse.com</span>
          </div>
          <div class="flex justify-between">
            <span class="text-stone-400">Claimed Timestamp:</span>
            <span class="text-stone-200">2026-09-01 10:00:00 UTC</span>
          </div>
        </div>
      </div>
    </div>
    `;
  },

  renderModalsAndDrawers: function() {
    return `
    <!-- Modal 1: Wire Transfer Review & Receipt Modal -->
    <div id="modal-wire-review" class="fixed inset-0 z-50 hidden modal-backdrop flex items-center justify-center p-4">
      <div class="w-full max-w-2xl rounded-2xl bg-surface-dark border border-sovereign-border-dark shadow-2xl overflow-hidden animate-fade-in text-xs space-y-4 p-6">
        <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-3">
          <div class="flex items-center gap-2">
            ${icon('eye', 'w-4 h-4 text-amber-400')}
            <span class="font-bold text-sm text-stone-100">Inspect Bank Wire Transfer Receipt</span>
          </div>
          <button onclick="closeModal('wire-review')" class="p-1 rounded text-stone-400 hover:text-white">&times;</button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <!-- Left: Receipt Screenshot Preview -->
          <div class="space-y-2">
            <div class="text-[11px] text-stone-400">Student Uploaded Wire Proof</div>
            <div class="h-64 rounded-xl bg-black border border-sovereign-border-dark overflow-hidden relative group">
              <img src="https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=800&q=80" alt="Bank Receipt" class="w-full h-full object-cover">
              <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <span class="px-2 py-1 rounded bg-black/80 text-white font-mono text-[10px]">Click to Zoom</span>
              </div>
            </div>
          </div>

          <!-- Right: Details & Settlement Action -->
          <div class="space-y-3 font-mono">
            <div class="p-3 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark space-y-1.5">
              <div class="flex justify-between">
                <span class="text-stone-400">Order Ref:</span>
                <span class="text-stone-200 font-bold">EDC-2026-99182</span>
              </div>
              <div class="flex justify-between">
                <span class="text-stone-400">Student:</span>
                <span class="text-stone-200">Hassan Raza</span>
              </div>
              <div class="flex justify-between">
                <span class="text-stone-400">Expected Amount:</span>
                <span class="text-amber-400 font-bold text-sm">₨ 8,500</span>
              </div>
              <div class="flex justify-between">
                <span class="text-stone-400">Bank Target:</span>
                <span class="text-stone-200">Meezan Bank Ltd</span>
              </div>
              <div class="flex justify-between">
                <span class="text-stone-400">Student Ref:</span>
                <span class="text-stone-200">MEZN-PK-9812401</span>
              </div>
            </div>

            <div class="space-y-1 font-sans">
              <label class="text-[11px] text-stone-400">Settlement Reference / Bank TXN ID</label>
              <input type="text" value="MEZN-PK-9812401" class="w-full px-2.5 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark font-mono text-stone-200">
            </div>

            <div class="space-y-1 font-sans">
              <label class="text-[11px] text-stone-400">Staff Verification Note</label>
              <input type="text" placeholder="Verified in Meezan Business Portal..." class="w-full px-2.5 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200">
            </div>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-sovereign-border-dark">
          <button onclick="closeModal('wire-review')" class="px-3.5 py-1.5 rounded-lg bg-surface-elevatedDark text-stone-300 hover:text-white">Cancel</button>
          <button onclick="closeModal('wire-review')" class="px-3.5 py-1.5 rounded-lg bg-rose-600/20 text-rose-300 border border-rose-500/30 hover:bg-rose-600/30 font-semibold">Reject Transfer</button>
          <button onclick="closeModal('wire-review')" class="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold btn-specular">Approve Transfer & Activate</button>
        </div>
      </div>
    </div>

    <!-- Modal 2: Course Edit Modal -->
    <div id="modal-course-edit" class="fixed inset-0 z-50 hidden modal-backdrop flex items-center justify-center p-4">
      <div class="w-full max-w-xl rounded-2xl bg-surface-dark border border-sovereign-border-dark shadow-2xl p-6 text-xs space-y-4">
        <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-3">
          <span class="font-bold text-sm text-stone-100">Course Metadata & Regional Pricing</span>
          <button onclick="closeModal('course-edit')" class="text-stone-400 hover:text-white">&times;</button>
        </div>
        <div class="space-y-3">
          <div>
            <label class="text-stone-400 text-[11px]">Course Title</label>
            <input type="text" value="Enterprise Next.js 15 & Server Actions Architecture" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-semibold">
          </div>
          <div>
            <label class="text-stone-400 text-[11px]">URL Slug</label>
            <input type="text" value="enterprise-nextjs-15-server-actions" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="text-stone-400 text-[11px]">Price PKR (₨)</label>
              <input type="text" value="12500" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
            </div>
            <div>
              <label class="text-stone-400 text-[11px]">Price INR (₹)</label>
              <input type="text" value="3750" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
            </div>
            <div>
              <label class="text-stone-400 text-[11px]">Price USD ($)</label>
              <input type="text" value="45" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
            </div>
          </div>
          <div>
            <label class="text-stone-400 text-[11px]">Bunny Stream Collection ID</label>
            <input type="text" value="col_763761_next15" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-sovereign-border-dark">
          <button onclick="closeModal('course-edit')" class="px-3 py-1.5 rounded-lg bg-surface-elevatedDark text-stone-300">Cancel</button>
          <button onclick="closeModal('course-edit')" class="px-4 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white font-semibold btn-specular">Save Course</button>
        </div>
      </div>
    </div>

    <!-- Drawer 3: 360 User Inspector Slide-Over -->
    <div id="drawer-user-360" class="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-surface-dark border-l border-sovereign-border-dark shadow-2xl p-6 hidden flex flex-col justify-between text-xs animate-slide-left">
      <div class="space-y-5">
        <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-3">
          <div>
            <div class="font-bold text-sm text-stone-100">360 Student Inspector</div>
            <div class="text-[11px] text-stone-400 font-mono">usr_pk_98124</div>
          </div>
          <button onclick="closeDrawer('user-360')" class="text-stone-400 hover:text-white">&times;</button>
        </div>

        <div class="space-y-3 font-mono">
          <div class="p-3 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark space-y-2">
            <div class="flex justify-between font-sans">
              <span class="text-stone-400">Name:</span>
              <span class="font-bold text-stone-200">Amina Khan</span>
            </div>
            <div class="flex justify-between font-sans">
              <span class="text-stone-400">Email:</span>
              <span class="text-stone-200">amina.khan@edclipse.pk</span>
            </div>
            <div class="flex justify-between font-sans">
              <span class="text-stone-400">Billing Residency:</span>
              <span class="text-brand-400 font-bold">PAKISTAN (PKR ₨)</span>
            </div>
            <div class="flex justify-between font-sans">
              <span class="text-stone-400">Wallet Balance:</span>
              <span class="text-emerald-400 font-bold">₨ 4,500</span>
            </div>
            <div class="flex justify-between font-sans">
              <span class="text-stone-400">Active Membership:</span>
              <span class="text-stone-200">Starter (30-Day)</span>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark space-y-1.5 font-sans">
            <div class="font-bold text-stone-200">Direct Admin Balance Adjustment</div>
            <div class="flex gap-2 pt-1 font-mono">
              <input type="text" placeholder="Amount (e.g. 1000)" class="flex-1 px-2.5 py-1 rounded bg-[#09090d] border border-sovereign-border-dark text-stone-200">
              <button class="px-3 py-1 rounded bg-brand-600 text-white font-semibold">Credit</button>
            </div>
          </div>
        </div>
      </div>

      <div class="pt-4 border-t border-sovereign-border-dark flex justify-end gap-2 font-sans">
        <button onclick="closeDrawer('user-360')" class="px-4 py-2 rounded-lg bg-surface-elevatedDark text-stone-300">Close</button>
      </div>
    </div>

    <!-- Modal 4: Account Status Mutation Modal -->
    <div id="modal-status-mutation" class="fixed inset-0 z-50 hidden modal-backdrop flex items-center justify-center p-4">
      <div class="w-full max-w-sm rounded-2xl bg-surface-dark border border-sovereign-border-dark shadow-2xl p-6 text-xs space-y-4">
        <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-3">
          <span class="font-bold text-sm text-stone-100">Mutate Student Account Status</span>
          <button onclick="closeModal('status-mutation')" class="text-stone-400 hover:text-white">&times;</button>
        </div>
        <div class="space-y-3">
          <div>
            <label class="text-stone-400 text-[11px]">Target Status</label>
            <select class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-semibold">
              <option value="ACTIVE">ACTIVE (Full Platform Access)</option>
              <option value="SUSPENDED">SUSPENDED (Immediate Session Eviction)</option>
              <option value="REJECTED">REJECTED (Application Denied)</option>
            </select>
          </div>
          <div>
            <label class="text-stone-400 text-[11px]">Audit Justification</label>
            <textarea placeholder="Reason recorded in forensic audit log..." class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 h-20"></textarea>
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-sovereign-border-dark">
          <button onclick="closeModal('status-mutation')" class="px-3 py-1.5 rounded-lg bg-surface-elevatedDark text-stone-300">Cancel</button>
          <button onclick="closeModal('status-mutation')" class="px-4 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white font-semibold btn-specular">Update Status</button>
        </div>
      </div>
    </div>

    <!-- Modal 5: Break-Glass Escalation Modal -->
    <div id="modal-break-glass" class="fixed inset-0 z-50 hidden modal-backdrop flex items-center justify-center p-4">
      <div class="w-full max-w-md rounded-2xl bg-[#14080a] border border-rose-500/40 shadow-2xl p-6 text-xs space-y-4">
        <div class="flex items-center gap-2.5 text-rose-400 border-b border-rose-500/20 pb-3">
          ${icon('shieldAlert', 'w-5 h-5')}
          <span class="font-bold text-sm text-white">Emergency Break-Glass Escalation</span>
        </div>
        <p class="text-stone-300 leading-relaxed">
          Break-glass temporarily elevates your staff session to Super Admin for <strong class="text-white">2 hours</strong>. This triggers an immutable <strong class="text-rose-400">dual-log security event</strong> broadcasted to all platform owners.
        </p>
        <div>
          <label class="text-stone-400 text-[11px]">Emergency Incident Justification (Mandatory)</label>
          <input type="text" placeholder="e.g. Critical payment gateway outage triage" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-dark border border-rose-500/30 text-stone-100">
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-rose-500/20">
          <button onclick="closeModal('break-glass')" class="px-3 py-1.5 rounded-lg bg-surface-dark text-stone-300">Cancel</button>
          <button onclick="closeModal('break-glass')" class="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold btn-specular">Authorize Escalation</button>
        </div>
      </div>
    </div>

    <!-- Modal 6: Command Palette (Ctrl+K) -->
    <div id="modal-command-palette" class="fixed inset-0 z-50 hidden modal-backdrop flex items-start justify-center pt-20 p-4">
      <div class="w-full max-w-lg rounded-2xl bg-surface-dark border border-sovereign-border-dark shadow-2xl overflow-hidden text-xs">
        <div class="p-3 border-b border-sovereign-border-dark flex items-center gap-2 bg-surface-elevatedDark">
          ${icon('search', 'w-4 h-4 text-brand-400')}
          <input id="command-search" type="text" placeholder="Search 22 administrative routes, courses, or students..." class="w-full bg-transparent text-stone-200 placeholder-stone-500 focus:outline-none">
          <span class="px-1.5 py-0.5 rounded bg-black/40 text-stone-400 font-mono text-[10px]">ESC</span>
        </div>
        <div class="p-2 max-h-72 overflow-y-auto space-y-1">
          <button onclick="switchView('dashboard'); closeModal('command-palette')" class="w-full p-2 rounded-lg hover:bg-surface-elevatedDark flex items-center justify-between text-left">
            <span class="text-stone-200 font-medium">Dashboard Overview</span>
            <span class="font-mono text-stone-400 text-[10px]">/admin</span>
          </button>
          <button onclick="switchView('payments'); closeModal('command-palette')" class="w-full p-2 rounded-lg hover:bg-surface-elevatedDark flex items-center justify-between text-left">
            <span class="text-stone-200 font-medium">Orders & Payments</span>
            <span class="font-mono text-stone-400 text-[10px]">/admin/payments</span>
          </button>
          <button onclick="switchView('users'); closeModal('command-palette')" class="w-full p-2 rounded-lg hover:bg-surface-elevatedDark flex items-center justify-between text-left">
            <span class="text-stone-200 font-medium">Student Directory</span>
            <span class="font-mono text-stone-400 text-[10px]">/admin/users</span>
          </button>
          <button onclick="switchView('courses'); closeModal('command-palette')" class="w-full p-2 rounded-lg hover:bg-surface-elevatedDark flex items-center justify-between text-left">
            <span class="text-stone-200 font-medium">Course Catalog</span>
            <span class="font-mono text-stone-400 text-[10px]">/admin/courses</span>
          </button>
          <button onclick="switchView('support'); closeModal('command-palette')" class="w-full p-2 rounded-lg hover:bg-surface-elevatedDark flex items-center justify-between text-left">
            <span class="text-stone-200 font-medium">Support Desk Console</span>
            <span class="font-mono text-stone-400 text-[10px]">/admin/support</span>
          </button>
        </div>
      </div>
    </div>
    `;
  }
};
