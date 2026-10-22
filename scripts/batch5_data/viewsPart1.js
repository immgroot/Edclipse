const { icon } = require('./icons');
const data = require('./mockData');

module.exports = {
  renderDashboard: function() {
    return `
    <div class="space-y-6">
      <!-- Top Title & Metrics Action -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Executive Operations Pulse</span>
            <span class="px-2 py-0.5 text-[10px] font-semibold tracking-wider rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">LIVE PLATFORM</span>
          </h1>
          <p class="text-xs text-stone-400">High-density operational telemetry, revenue velocity, and critical queues.</p>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="refreshData()" class="px-3 py-1.5 rounded-lg bg-surface-dark border border-sovereign-border-dark text-xs font-medium text-stone-300 hover:text-white hover:bg-surface-elevatedDark flex items-center gap-1.5 transition-colors">
            ${icon('refresh', 'w-3.5 h-3.5 text-stone-400')}
            <span>Refresh</span>
          </button>
          <button onclick="openModal('course-edit')" class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular flex items-center gap-1.5 transition-all">
            ${icon('plus', 'w-3.5 h-3.5')}
            <span>New Course</span>
          </button>
        </div>
      </div>

      <!-- KPI Grid (5 high-density cards) -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <!-- Card 1: Active Students -->
        <div class="p-4 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-2">
          <div class="flex items-center justify-between text-xs text-stone-400">
            <span>Active Students</span>
            <span class="text-emerald-400 font-semibold font-mono">${data.kpis.activeStudentsGrowth}</span>
          </div>
          <div class="text-2xl font-bold font-mono text-stone-100 tracking-tight">${data.kpis.activeStudents}</div>
          <div class="text-[11px] text-stone-400 flex items-center gap-1">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            <span>Across PK, IN & Global</span>
          </div>
        </div>

        <!-- Card 2: Monthly Revenue -->
        <div class="p-4 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-2">
          <div class="flex items-center justify-between text-xs text-stone-400">
            <span>Monthly Revenue</span>
            <span class="text-emerald-400 font-semibold font-mono">${data.kpis.revenueGrowth}</span>
          </div>
          <div class="text-xl font-bold font-mono text-stone-100 tracking-tight truncate">${data.kpis.monthlyRevenuePKR}</div>
          <div class="text-[11px] text-stone-400 font-mono">${data.kpis.monthlyRevenueUSD} equiv.</div>
        </div>

        <!-- Card 3: Video Streamed -->
        <div class="p-4 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-2">
          <div class="flex items-center justify-between text-xs text-stone-400">
            <span>Stream Delivery</span>
            <span class="text-brand-400 font-semibold font-mono">${data.kpis.bandwidthGB}</span>
          </div>
          <div class="text-xl font-bold font-mono text-stone-100 tracking-tight">${data.kpis.videoHoursStreamed}</div>
          <div class="text-[11px] text-stone-400">Bunny CDN 763761</div>
        </div>

        <!-- Card 4: Pending Wire Queue -->
        <div class="p-4 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-2 cursor-pointer hover:border-amber-500/40 transition-colors" onclick="switchView('payments')">
          <div class="flex items-center justify-between text-xs text-stone-400">
            <span>Pending Wires</span>
            <span class="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
          </div>
          <div class="text-2xl font-bold font-mono text-amber-400 tracking-tight">${data.kpis.pendingWireTransfers} Orders</div>
          <div class="text-[11px] text-amber-400/80 hover:underline">Requires manual verification &rarr;</div>
        </div>

        <!-- Card 5: Open Support SLA -->
        <div class="p-4 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-2 cursor-pointer hover:border-brand-500/40 transition-colors" onclick="switchView('support')">
          <div class="flex items-center justify-between text-xs text-stone-400">
            <span>Support Queue</span>
            <span class="text-xs font-mono text-stone-400">7 Active</span>
          </div>
          <div class="text-2xl font-bold font-mono text-stone-100 tracking-tight">100% On-SLA</div>
          <div class="text-[11px] text-stone-400">Avg first reply: 18 mins</div>
        </div>
      </div>

      <!-- Main Operational Grid: Charts & Actionables -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <!-- Left 2 Cols: 30-Day Velocity Chart & Fast Approvals -->
        <div class="lg:col-span-2 space-y-5">
          <!-- Sparkline / Velocity Graphic -->
          <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <h2 class="text-sm font-semibold text-stone-100">Enrollment & Revenue Velocity (30 Days)</h2>
                <p class="text-xs text-stone-400">Daily enrollment trends across Tier Subscriptions vs Single Course Unlocks.</p>
              </div>
              <div class="flex items-center gap-2 text-xs">
                <span class="inline-flex items-center gap-1 text-brand-400 font-medium">
                  <span class="w-2.5 h-2.5 rounded-sm bg-brand-500"></span> Subscriptions
                </span>
                <span class="inline-flex items-center gap-1 text-emerald-400 font-medium">
                  <span class="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span> Direct Unlocks
                </span>
              </div>
            </div>

            <!-- Simulated SVG High-Tech Area Chart -->
            <div class="h-44 w-full bg-[#0a0a0f] rounded-xl border border-white/5 p-3 flex flex-col justify-between relative overflow-hidden">
              <svg class="w-full h-full" viewBox="0 0 600 120" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="gradViolet" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.35"/>
                    <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.0"/>
                  </linearGradient>
                  <linearGradient id="gradEmerald" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stop-color="#10b981" stop-opacity="0.3"/>
                    <stop offset="100%" stop-color="#10b981" stop-opacity="0.0"/>
                  </linearGradient>
                </defs>
                <!-- Grid Lines -->
                <line x1="0" y1="30" x2="600" y2="30" stroke="#272732" stroke-dasharray="3,3" stroke-width="0.7"/>
                <line x1="0" y1="60" x2="600" y2="60" stroke="#272732" stroke-dasharray="3,3" stroke-width="0.7"/>
                <line x1="0" y1="90" x2="600" y2="90" stroke="#272732" stroke-dasharray="3,3" stroke-width="0.7"/>
                <!-- Area Path 1 -->
                <path d="M0,100 Q60,70 120,75 T240,55 T360,40 T480,25 T600,15 L600,120 L0,120 Z" fill="url(#gradViolet)"/>
                <path d="M0,100 Q60,70 120,75 T240,55 T360,40 T480,25 T600,15" fill="none" stroke="#8b5cf6" stroke-width="2.2"/>
                <!-- Area Path 2 -->
                <path d="M0,110 Q60,95 120,85 T240,70 T360,65 T480,50 T600,42 L600,120 L0,120 Z" fill="url(#gradEmerald)"/>
                <path d="M0,110 Q60,95 120,85 T240,70 T360,65 T480,50 T600,42" fill="none" stroke="#10b981" stroke-width="2"/>
              </svg>
              <div class="flex justify-between text-[10px] font-mono text-stone-400 pt-1 border-t border-white/5">
                <span>Oct 01</span>
                <span>Oct 06</span>
                <span>Oct 11</span>
                <span>Oct 16</span>
                <span>Oct 22 (Today)</span>
              </div>
            </div>
          </div>

          <!-- Pending Approvals & Quick Triage -->
          <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-3.5">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-semibold text-stone-100 flex items-center gap-2">
                <span>Priority Review Queue</span>
                <span class="px-2 py-0.5 text-[10px] font-mono bg-amber-500/10 text-amber-400 rounded-md border border-amber-500/20">3 Orders Waiting</span>
              </h2>
              <button onclick="switchView('payments')" class="text-xs text-brand-400 hover:text-brand-300 font-medium">View all payments &rarr;</button>
            </div>
            
            <div class="space-y-2">
              ${data.payments.filter(p => p.status === 'UNDER_REVIEW').map(p => `
                <div class="flex items-center justify-between p-3 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark hover:border-brand-500/30 transition-all text-xs">
                  <div class="flex items-center gap-3">
                    <div class="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center font-mono font-bold text-xs">
                      WIRE
                    </div>
                    <div>
                      <div class="font-semibold text-stone-200">${p.userName} <span class="text-stone-400 font-mono text-[11px]">(${p.orderNumber})</span></div>
                      <div class="text-[11px] text-stone-400">${p.purpose} • ${p.bankName}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-3">
                    <div class="text-right">
                      <div class="font-mono font-bold text-stone-200">${p.amountFormatted}</div>
                      <div class="text-[10px] text-amber-400 font-mono">Under Review</div>
                    </div>
                    <button onclick="openModal('wire-review')" class="px-3 py-1 rounded-lg bg-brand-600 hover:bg-brand-500 text-white font-medium text-xs shadow-xs transition-colors">
                      Inspect Receipt
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Right Col: Platform Health & Bunny CDN Status -->
        <div class="space-y-5">
          <!-- Infrastructure Status -->
          <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-4">
            <h2 class="text-sm font-semibold text-stone-100 flex items-center justify-between">
              <span>Platform Health Check</span>
              <span class="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
            </h2>
            <div class="space-y-3 text-xs">
              <div class="flex items-center justify-between p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark">
                <span class="text-stone-300 flex items-center gap-2">
                  ${icon('database', 'w-3.5 h-3.5 text-brand-400')}
                  <span>PostgreSQL 16 Pool</span>
                </span>
                <span class="font-mono text-emerald-400 font-semibold">${data.health.dbPool.latency}</span>
              </div>
              <div class="flex items-center justify-between p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark">
                <span class="text-stone-300 flex items-center gap-2">
                  ${icon('video', 'w-3.5 h-3.5 text-brand-400')}
                  <span>Bunny Stream Library</span>
                </span>
                <span class="font-mono text-emerald-400 font-semibold">Ready (763761)</span>
              </div>
              <div class="flex items-center justify-between p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark">
                <span class="text-stone-300 flex items-center gap-2">
                  ${icon('payments', 'w-3.5 h-3.5 text-brand-400')}
                  <span>Regional Billing Engine</span>
                </span>
                <span class="font-mono text-emerald-400 font-semibold">PK/IN/GL Active</span>
              </div>
              <div class="flex items-center justify-between p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark">
                <span class="text-stone-300 flex items-center gap-2">
                  ${icon('trials', 'w-3.5 h-3.5 text-amber-400')}
                  <span>Trial Security Signals</span>
                </span>
                <span class="font-mono text-amber-400 font-semibold">${data.kpis.trialAbuseAlerts} Flags</span>
              </div>
            </div>
            <button onclick="switchView('health')" class="w-full py-2 rounded-lg bg-surface-elevatedDark hover:bg-white/5 border border-sovereign-border-dark text-xs text-stone-300 font-medium transition-colors text-center block">
              Open Health Diagnostics &rarr;
            </button>
          </div>

          <!-- Quick Shortcuts -->
          <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-3">
            <h2 class="text-sm font-semibold text-stone-100">Operational Shortcuts</h2>
            <div class="grid grid-cols-2 gap-2 text-xs">
              <button onclick="switchView('users')" class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark hover:border-brand-500/40 text-left transition-all">
                <div class="font-semibold text-stone-200">User Directory</div>
                <div class="text-[10px] text-stone-400">14,820 students</div>
              </button>
              <button onclick="switchView('support')" class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark hover:border-brand-500/40 text-left transition-all">
                <div class="font-semibold text-stone-200">Support Desk</div>
                <div class="text-[10px] text-stone-400">7 active tickets</div>
              </button>
              <button onclick="switchView('membership-tiers')" class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark hover:border-brand-500/40 text-left transition-all">
                <div class="font-semibold text-stone-200">Tiers & Quotas</div>
                <div class="text-[10px] text-stone-400">5 active tiers</div>
              </button>
              <button onclick="switchView('audit')" class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark hover:border-brand-500/40 text-left transition-all">
                <div class="font-semibold text-stone-200">Audit Logs</div>
                <div class="text-[10px] text-stone-400">Forensic trail</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    `;
  },

  renderProgress: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Student Learning Progress & Telemetry</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/progress</span>
          </h1>
          <p class="text-xs text-stone-400">Video watch analytics, lecture completion metrics, and drop-off rate telemetry.</p>
        </div>
      </div>

      <!-- High Density Table (DEC-020: 36-40px rows) -->
      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <div class="p-3 border-b border-sovereign-border-dark flex items-center justify-between bg-surface-elevatedDark text-xs">
          <div class="flex items-center gap-2">
            <span class="font-semibold text-stone-300">Catalog Completion Telemetry</span>
            <span class="text-stone-400">(${data.courses.length} Active Courses)</span>
          </div>
          <div class="flex items-center gap-2">
            <input type="text" placeholder="Filter courses..." class="px-2.5 py-1 rounded bg-[#09090d] border border-sovereign-border-dark text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-brand-500 w-48">
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium">
                <th class="px-4 py-2">Course Title</th>
                <th class="px-4 py-2">Total Lectures</th>
                <th class="px-4 py-2">Enrolled Students</th>
                <th class="px-4 py-2">Avg Completion</th>
                <th class="px-4 py-2">Bunny Stream Sync</th>
                <th class="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-sovereign-border-dark font-mono">
              ${data.courses.map(c => `
                <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                  <td class="px-4 py-2 font-sans font-medium text-stone-200 flex items-center gap-2">
                    <span class="w-2 h-2 rounded-full ${c.status === 'PUBLISHED' ? 'bg-emerald-400' : 'bg-stone-500'}"></span>
                    <span class="truncate max-w-xs">${c.title}</span>
                  </td>
                  <td class="px-4 py-2 text-stone-300">${c.totalLectures} lectures (${c.durationHrs})</td>
                  <td class="px-4 py-2 text-stone-300">${c.enrollments.toLocaleString()}</td>
                  <td class="px-4 py-2">
                    <div class="flex items-center gap-2">
                      <div class="w-16 h-1.5 rounded-full bg-stone-800 overflow-hidden">
                        <div class="h-full bg-brand-500 rounded-full" style="width: ${c.completionRate}"></div>
                      </div>
                      <span class="text-stone-200">${c.completionRate}</span>
                    </div>
                  </td>
                  <td class="px-4 py-2 font-sans">
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">SYNCED</span>
                  </td>
                  <td class="px-4 py-2 text-right font-sans">
                    <button onclick="switchView('content')" class="text-brand-400 hover:text-brand-300 font-medium">Inspect &rarr;</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
    `;
  },

  renderCourses: function() {
    return `
    <div class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Course Catalog Management</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/courses</span>
          </h1>
          <p class="text-xs text-stone-400">Curriculum catalog, regional pricing matrix, and publication states.</p>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="openModal('course-edit')" class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular flex items-center gap-1.5 transition-all">
            ${icon('plus', 'w-3.5 h-3.5')}
            <span>Add Course</span>
          </button>
        </div>
      </div>

      <!-- High-Density Courses Table (DEC-020) -->
      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <div class="p-3 border-b border-sovereign-border-dark flex items-center justify-between bg-surface-elevatedDark text-xs">
          <div class="flex items-center gap-3">
            <span class="font-semibold text-stone-200">Catalog Inventory</span>
            <span class="text-stone-400">5 items</span>
          </div>
          <div class="text-[11px] text-stone-400">
            Drag handle reordering supported via <code class="font-mono text-brand-400">/api/admin/courses/reorder</code>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium">
                <th class="px-4 py-2">Course</th>
                <th class="px-4 py-2">Status</th>
                <th class="px-4 py-2">Tier Inclusion</th>
                <th class="px-4 py-2 font-mono">PKR (₨)</th>
                <th class="px-4 py-2 font-mono">INR (₹)</th>
                <th class="px-4 py-2 font-mono">USD ($)</th>
                <th class="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-sovereign-border-dark font-mono">
              ${data.courses.map(c => `
                <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                  <td class="px-4 py-2 font-sans">
                    <div class="font-semibold text-stone-200">${c.title}</div>
                    <div class="text-[10px] text-stone-400 font-mono">${c.slug}</div>
                  </td>
                  <td class="px-4 py-2 font-sans">
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${c.status === 'PUBLISHED' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}">
                      ${c.status}
                    </span>
                  </td>
                  <td class="px-4 py-2 font-sans text-stone-300">${c.tier}</td>
                  <td class="px-4 py-2 text-stone-200">₨ ${c.pricePKR.toLocaleString()}</td>
                  <td class="px-4 py-2 text-stone-200">₹ ${c.priceINR.toLocaleString()}</td>
                  <td class="px-4 py-2 text-stone-200">$${c.priceUSD}</td>
                  <td class="px-4 py-2 text-right font-sans space-x-2">
                    <button onclick="openModal('course-edit')" class="text-brand-400 hover:text-brand-300 font-medium">Edit</button>
                    <button onclick="switchView('content')" class="text-stone-400 hover:text-white">Curriculum &rarr;</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
    `;
  },

  renderContent: function() {
    return `
    <div class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Curriculum Asset & Lecture Studio</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/content</span>
          </h1>
          <p class="text-xs text-stone-400">Lecture video sources, Bunny Stream video IDs, Subtitle tracks (WebVTT), and lecture attachments.</p>
        </div>
        <div class="flex items-center gap-2">
          <button class="px-3 py-1.5 rounded-lg bg-surface-dark border border-sovereign-border-dark text-xs text-stone-300 hover:text-white transition-colors">
            Bulk Publish
          </button>
          <button class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
            Add Section
          </button>
        </div>
      </div>

      <!-- Curriculum Tree View -->
      <div class="space-y-4">
        ${data.curriculumSections.map(sec => `
          <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
            <div class="p-3.5 bg-surface-elevatedDark border-b border-sovereign-border-dark flex items-center justify-between">
              <div class="flex items-center gap-2.5">
                <span class="w-6 h-6 rounded-md bg-brand-500/10 text-brand-400 flex items-center justify-center font-mono text-xs font-bold">${sec.order}</span>
                <span class="font-semibold text-sm text-stone-200">${sec.title}</span>
              </div>
              <div class="flex items-center gap-2 text-xs">
                <span class="text-stone-400">${sec.lectures.length} Lectures</span>
                <button class="text-brand-400 hover:underline">+ Lecture</button>
              </div>
            </div>
            <div class="divide-y divide-sovereign-border-dark font-mono text-xs">
              ${sec.lectures.map(lec => `
                <div class="h-10 px-4 flex items-center justify-between hover:bg-surface-elevatedDark/40 transition-colors">
                  <div class="flex items-center gap-3 font-sans">
                    ${icon('video', 'w-4 h-4 text-stone-400')}
                    <span class="font-medium text-stone-200">${lec.title}</span>
                    <span class="text-stone-400 font-mono text-[11px]">(${lec.duration})</span>
                  </div>
                  <div class="flex items-center gap-4">
                    <span class="text-stone-400 text-[11px] font-mono">Bunny: ${lec.bunnyId}</span>
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-brand-500/10 text-brand-300 border border-brand-500/20">${lec.subtitles} Subtitles</span>
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-stone-800 text-stone-300">${lec.attachments} Attachment</span>
                    <button class="font-sans text-brand-400 hover:underline">Edit</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    </div>
    `;
  },

  renderHomepage: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Dynamic Homepage Shelf Reorder</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/homepage</span>
          </h1>
          <p class="text-xs text-stone-400">Configure storefront shelves with strict 8-Course row limit enforcement (DEC-025).</p>
        </div>
        <button class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
          Save Shelf Order
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <!-- Shelf 1: Featured Courses -->
        <div class="p-4 rounded-xl border border-sovereign-border-dark bg-surface-dark space-y-3">
          <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-2.5">
            <div>
              <div class="font-bold text-sm text-stone-200">Shelf 1: Featured Masterclasses</div>
              <div class="text-[11px] text-stone-400">Audience: All Regions • Limit: Max 8 Courses (DEC-025)</div>
            </div>
            <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400">4 / 8 SLOTS</span>
          </div>
          <div class="space-y-1.5 text-xs font-mono">
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark flex items-center justify-between">
              <span class="font-sans text-stone-200">1. Enterprise Next.js 15 & Server Actions</span>
              <span class="text-stone-400 font-sans">Slot 1</span>
            </div>
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark flex items-center justify-between">
              <span class="font-sans text-stone-200">2. Sovereign UI Design Systems</span>
              <span class="text-stone-400 font-sans">Slot 2</span>
            </div>
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark flex items-center justify-between">
              <span class="font-sans text-stone-200">3. Agentic AI Engineering</span>
              <span class="text-stone-400 font-sans">Slot 3</span>
            </div>
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark flex items-center justify-between">
              <span class="font-sans text-stone-200">4. PostgreSQL 16 High-Throughput</span>
              <span class="text-stone-400 font-sans">Slot 4</span>
            </div>
          </div>
        </div>

        <!-- Shelf 2: Regional Best Sellers -->
        <div class="p-4 rounded-xl border border-sovereign-border-dark bg-surface-dark space-y-3">
          <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-2.5">
            <div>
              <div class="font-bold text-sm text-stone-200">Shelf 2: Top Unlocks (Pakistan / PKR)</div>
              <div class="text-[11px] text-stone-400">Target: PKR Residency • Filter: Fast Career Progression</div>
            </div>
            <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400">3 / 8 SLOTS</span>
          </div>
          <div class="space-y-1.5 text-xs font-mono">
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark flex items-center justify-between">
              <span class="font-sans text-stone-200">1. Enterprise Next.js 15 & Server Actions</span>
              <span class="text-stone-400 font-sans">Slot 1</span>
            </div>
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark flex items-center justify-between">
              <span class="font-sans text-stone-200">2. PostgreSQL 16 High-Throughput</span>
              <span class="text-stone-400 font-sans">Slot 2</span>
            </div>
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark flex items-center justify-between">
              <span class="font-sans text-stone-200">3. Sovereign UI Design Systems</span>
              <span class="text-stone-400 font-sans">Slot 3</span>
            </div>
          </div>
        </div>
      </div>
    </div>
    `;
  },

  renderFaq: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Knowledgebase & Student FAQ Administration</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/faq</span>
          </h1>
          <p class="text-xs text-stone-400">Manage published student help articles, billing FAQs, and regional payment guides.</p>
        </div>
        <button class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
          New FAQ Article
        </button>
      </div>

      <div class="space-y-3">
        <div class="p-4 rounded-xl border border-sovereign-border-dark bg-surface-dark space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-stone-200">How do manual bank wire transfers work in Pakistan?</span>
            <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400">PUBLISHED</span>
          </div>
          <p class="text-xs text-stone-400 leading-relaxed">
            Students select Manual Wire, receive our Meezan Bank account details, transfer the exact PKR amount, and upload the bank transaction receipt. Our finance team verifies the transfer and activates the account within 2 hours.
          </p>
        </div>
        <div class="p-4 rounded-xl border border-sovereign-border-dark bg-surface-dark space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-stone-200">What are the 30-Day membership credit allowances?</span>
            <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400">PUBLISHED</span>
          </div>
          <p class="text-xs text-stone-400 leading-relaxed">
            Per DEC-030, membership tiers provide structured monthly course unlock tokens: Starter (1), Core (2), Plus (4), Elite (8), Unlimited (All). Unused allowances remain valid throughout the 30-day billing cycle.
          </p>
        </div>
      </div>
    </div>
    `;
  },

  renderTracks: function() {
    return `
    <div class="max-w-3xl mx-auto py-8 space-y-6">
      <div class="p-8 rounded-3xl bg-surface-dark border border-sovereign-border-dark text-center space-y-5">
        <div class="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
          ${icon('tracks', 'w-8 h-8')}
        </div>
        <div class="space-y-2">
          <h1 class="text-lg font-bold text-stone-100">
            Specialized Learning Tracks Decommissioned
          </h1>
          <p class="text-xs text-stone-400 max-w-md mx-auto leading-relaxed">
            The Specialized Learning Tracks administrative interface was safely retired in Staff & Permissions 3.2. Existing database rows are preserved in storage, and student career paths are managed through direct course enrollments.
          </p>
        </div>
        <div class="pt-2">
          <button onclick="switchView('courses')" class="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular inline-flex items-center gap-2">
            <span>Manage Course Catalog</span>
            <span>&rarr;</span>
          </button>
        </div>
      </div>
    </div>
    `;
  },

  renderTiers: function() {
    return `
    <div class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>30-Day Membership Tiers & Quotas</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/membership-tiers</span>
          </h1>
          <p class="text-xs text-stone-400">Configure tier prices across regions, credit allowances (DEC-030), and manual renewal protections (DEC-026).</p>
        </div>
      </div>

      <!-- Tiers Grid (5 Cards) -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3.5">
        ${data.membershipTiers.map(t => `
          <div class="p-4 rounded-xl border border-sovereign-border-dark bg-surface-dark flex flex-col justify-between space-y-4 hover:border-brand-500/40 transition-colors">
            <div class="space-y-3">
              <div class="flex items-center justify-between">
                <span class="font-bold text-sm text-stone-100">${t.name}</span>
                <span class="text-[10px] font-mono px-2 py-0.5 rounded bg-brand-500/10 text-brand-400 border border-brand-500/20">30 DAYS</span>
              </div>
              <div class="space-y-1">
                <div class="text-lg font-bold font-mono text-stone-100">₨ ${t.pricePKR.toLocaleString()}</div>
                <div class="text-[11px] font-mono text-stone-400">₹ ${t.priceINR.toLocaleString()} • $${t.priceUSD}</div>
              </div>
              <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-[11px] space-y-1.5">
                <div class="flex justify-between text-stone-300">
                  <span>Initial Credits:</span>
                  <span class="font-mono font-bold text-brand-400">${t.initialCredits}</span>
                </div>
                <div class="flex justify-between text-stone-300">
                  <span>Renewal Credits:</span>
                  <span class="font-mono font-bold text-brand-400">${t.renewalCredits}</span>
                </div>
                <div class="text-[10px] text-emerald-400 pt-1 border-t border-sovereign-border-dark font-mono">${t.renewalPolicy}</div>
              </div>
              <ul class="text-[11px] text-stone-400 space-y-1">
                ${t.features.map(f => `<li class="flex items-center gap-1.5">• <span>${f}</span></li>`).join('')}
              </ul>
            </div>
            <div class="pt-2 border-t border-sovereign-border-dark text-[11px] flex items-center justify-between text-stone-400">
              <span>Active:</span>
              <span class="font-mono text-stone-200 font-semibold">${t.activeSubscribers.toLocaleString()} students</span>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
    `;
  },

  renderOffers: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Promotional Offers & Coupon Manager</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/offers</span>
          </h1>
          <p class="text-xs text-stone-400">Limited-time coupon codes, regional discounts, and redemption tracking.</p>
        </div>
        <button class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
          Create Coupon
        </button>
      </div>

      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium">
              <th class="px-4 py-2">Coupon Code</th>
              <th class="px-4 py-2">Discount</th>
              <th class="px-4 py-2">Regional Scope</th>
              <th class="px-4 py-2">Usage</th>
              <th class="px-4 py-2">Expires At</th>
              <th class="px-4 py-2">Status</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-sovereign-border-dark font-mono">
            ${data.offers.map(o => `
              <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                <td class="px-4 py-2 font-bold text-brand-400">${o.code}</td>
                <td class="px-4 py-2 text-stone-200">${o.discountPercent}% OFF</td>
                <td class="px-4 py-2 font-sans text-stone-300">${o.region}</td>
                <td class="px-4 py-2 text-stone-300">${o.usedCount} / ${o.maxUses}</td>
                <td class="px-4 py-2 text-stone-400">${o.expiresAt}</td>
                <td class="px-4 py-2 font-sans">
                  <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${o.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-stone-800 text-stone-400'}">
                    ${o.status}
                  </span>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
    `;
  }
};
