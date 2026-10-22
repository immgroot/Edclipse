const { icon } = require('./icons');
const data = require('./mockData');

module.exports = {
  renderPayments: function() {
    return `
    <div class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Multi-Rail Financial Ledger & Wire Verification</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/payments</span>
          </h1>
          <p class="text-xs text-stone-400">Manage SafePay, Manual Bank Wire, NowPayments Crypto, and Internal Wallet transactions.</p>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="openModal('wire-review')" class="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold btn-specular flex items-center gap-1.5">
            ${icon('eye', 'w-3.5 h-3.5')}
            <span>Inspect Wire Receipt</span>
          </button>
        </div>
      </div>

      <!-- Financial Filter & Stat Ribbon -->
      <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <div class="p-3 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-1">
          <div class="text-stone-400">Total Settled (30d)</div>
          <div class="text-lg font-bold font-mono text-stone-100">${data.kpis.monthlyRevenuePKR}</div>
        </div>
        <div class="p-3 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-1">
          <div class="text-stone-400">SafePay Card Rails</div>
          <div class="text-lg font-bold font-mono text-emerald-400">₨ 2.41M (50%)</div>
        </div>
        <div class="p-3 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-1">
          <div class="text-stone-400">Manual Bank Wires</div>
          <div class="text-lg font-bold font-mono text-amber-400">₨ 1.84M (38%)</div>
        </div>
        <div class="p-3 rounded-xl bg-surface-dark border border-sovereign-border-dark space-y-1">
          <div class="text-stone-400">Crypto & Wallet</div>
          <div class="text-lg font-bold font-mono text-brand-400">₨ 0.57M (12%)</div>
        </div>
      </div>

      <!-- High Density Orders Table (DEC-020) -->
      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <div class="p-3 border-b border-sovereign-border-dark flex items-center justify-between bg-surface-elevatedDark text-xs">
          <div class="flex items-center gap-3">
            <span class="font-semibold text-stone-200">Transaction History</span>
            <span class="text-stone-400">Showing 5 authoritative records</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-[11px] text-stone-400">Filter Rail:</span>
            <select class="px-2 py-0.5 rounded bg-[#09090d] border border-sovereign-border-dark text-xs text-stone-200">
              <option>All Payment Rails</option>
              <option>Manual Bank Wire</option>
              <option>SafePay Direct</option>
              <option>NowPayments Crypto</option>
            </select>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium">
                <th class="px-4 py-2">Order / Student</th>
                <th class="px-4 py-2">Rail / Method</th>
                <th class="px-4 py-2 font-mono">Amount</th>
                <th class="px-4 py-2">Purpose</th>
                <th class="px-4 py-2">Status</th>
                <th class="px-4 py-2">Reference</th>
                <th class="px-4 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-sovereign-border-dark font-mono">
              ${data.payments.map(p => `
                <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                  <td class="px-4 py-2 font-sans">
                    <div class="font-semibold text-stone-200">${p.userName}</div>
                    <div class="text-[10px] text-stone-400 font-mono">${p.orderNumber}</div>
                  </td>
                  <td class="px-4 py-2 font-sans text-stone-300">
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono ${p.rail === 'MANUAL_BANK_WIRE' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' : 'bg-brand-500/10 text-brand-400'}">
                      ${p.rail}
                    </span>
                  </td>
                  <td class="px-4 py-2 font-bold text-stone-100">${p.amountFormatted}</td>
                  <td class="px-4 py-2 font-sans text-stone-300">${p.purpose}</td>
                  <td class="px-4 py-2 font-sans">
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${p.status === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20 animate-pulse'}">
                      ${p.status}
                    </span>
                  </td>
                  <td class="px-4 py-2 text-stone-400">${p.reference}</td>
                  <td class="px-4 py-2 text-right font-sans">
                    ${p.status === 'UNDER_REVIEW' 
                      ? `<button onclick="openModal('wire-review')" class="px-2.5 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-medium">Verify Wire</button>` 
                      : `<button class="text-stone-400 hover:text-white text-[11px]">Receipt</button>`}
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

  renderAccessMatrix: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Course Access Matrix & Entitlement Rules</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/access-matrix</span>
          </h1>
          <p class="text-xs text-stone-400">Authoritative course tier entitlements, credit allowance eligibility, and trial flags.</p>
        </div>
        <button class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
          Save Entitlements
        </button>
      </div>

      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium font-sans">
                <th class="px-4 py-2">Catalog Course</th>
                <th class="px-4 py-2">Starter (1 Token)</th>
                <th class="px-4 py-2">Core (2 Tokens)</th>
                <th class="px-4 py-2">Plus (4 Tokens)</th>
                <th class="px-4 py-2">Elite (8 Tokens)</th>
                <th class="px-4 py-2">Unlimited</th>
                <th class="px-4 py-2 text-right">Free Trial</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-sovereign-border-dark font-mono text-[11px]">
              ${data.accessMatrixRules.map(r => `
                <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                  <td class="px-4 py-2 font-sans font-semibold text-stone-200">${r.courseTitle}</td>
                  <td class="px-4 py-2 ${r.starter.includes('ALLOWANCE') ? 'text-amber-400' : r.starter === 'INCLUDED' ? 'text-emerald-400' : 'text-stone-500'}">${r.starter}</td>
                  <td class="px-4 py-2 ${r.core.includes('ALLOWANCE') ? 'text-amber-400' : r.core === 'INCLUDED' ? 'text-emerald-400' : 'text-stone-500'}">${r.core}</td>
                  <td class="px-4 py-2 ${r.plus.includes('ALLOWANCE') ? 'text-amber-400' : r.plus === 'INCLUDED' ? 'text-emerald-400' : 'text-stone-500'}">${r.plus}</td>
                  <td class="px-4 py-2 ${r.elite.includes('ALLOWANCE') ? 'text-amber-400' : r.elite === 'INCLUDED' ? 'text-emerald-400' : 'text-stone-500'}">${r.elite}</td>
                  <td class="px-4 py-2 text-emerald-400">${r.unlimited}</td>
                  <td class="px-4 py-2 text-right font-sans">
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono ${r.trial ? 'bg-emerald-500/10 text-emerald-400' : 'bg-stone-800 text-stone-400'}">
                      ${r.trial ? 'ELIGIBLE' : 'LOCKED'}
                    </span>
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

  renderSettings: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Regional Pricing & Platform Settings</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/settings</span>
          </h1>
          <p class="text-xs text-stone-400">Authoritative residency currency rates (PKR, INR, USD) and platform bank coordinates.</p>
        </div>
        <button class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
          Save Settings
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
        <!-- Card 1: Regional Currencies -->
        <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-4">
          <h2 class="text-sm font-semibold text-stone-200">Regional Currency Exchange Pegs</h2>
          <div class="space-y-3 font-mono">
            <div class="flex items-center justify-between p-3 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark">
              <div>
                <div class="font-bold text-stone-200">Pakistan Residency (PKR ₨)</div>
                <div class="text-[10px] text-stone-400">Base FX peg per 1 USD</div>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-stone-400">₨</span>
                <input type="text" value="${data.settings.rates.PKR}" class="w-20 px-2 py-1 rounded bg-[#09090d] border border-sovereign-border-dark text-stone-100 font-bold focus:outline-none focus:border-brand-500">
              </div>
            </div>
            <div class="flex items-center justify-between p-3 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark">
              <div>
                <div class="font-bold text-stone-200">India Residency (INR ₹)</div>
                <div class="text-[10px] text-stone-400">Base FX peg per 1 USD</div>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-stone-400">₹</span>
                <input type="text" value="${data.settings.rates.INR}" class="w-20 px-2 py-1 rounded bg-[#09090d] border border-sovereign-border-dark text-stone-100 font-bold focus:outline-none focus:border-brand-500">
              </div>
            </div>
            <div class="flex items-center justify-between p-3 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark">
              <div>
                <div class="font-bold text-stone-200">Global Residency (USD $)</div>
                <div class="text-[10px] text-stone-400">Standard Anchor Currency</div>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-stone-400">$</span>
                <input type="text" value="1.00" disabled class="w-20 px-2 py-1 rounded bg-[#09090d]/50 border border-sovereign-border-dark text-stone-400 font-bold cursor-not-allowed">
              </div>
            </div>
          </div>
        </div>

        <!-- Card 2: Platform Bank Account Details -->
        <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-4">
          <h2 class="text-sm font-semibold text-stone-200">Meezan Wire Receiving Account</h2>
          <div class="space-y-2.5 text-xs">
            <div>
              <label class="text-[11px] text-stone-400">Bank Title</label>
              <input type="text" value="${data.settings.bankDetails.bankName}" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
            </div>
            <div>
              <label class="text-[11px] text-stone-400">Account Title</label>
              <input type="text" value="${data.settings.bankDetails.accountTitle}" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="text-[11px] text-stone-400">Account Number</label>
                <input type="text" value="${data.settings.bankDetails.accountNumber}" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
              </div>
              <div>
                <label class="text-[11px] text-stone-400">Branch Code</label>
                <input type="text" value="${data.settings.bankDetails.branchCode}" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
              </div>
            </div>
            <div>
              <label class="text-[11px] text-stone-400">IBAN</label>
              <input type="text" value="${data.settings.bankDetails.iban}" class="w-full mt-1 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-200 font-mono">
            </div>
          </div>
        </div>
      </div>
    </div>
    `;
  },

  renderPlatformTeam: function() {
    return `
    <div class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Platform Team & RBAC 4.0 Governance</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/platform-team</span>
          </h1>
          <p class="text-xs text-stone-400">7 canonical staff roles, branch authority ceilings, and personal permission overrides.</p>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="openModal('break-glass')" class="px-3 py-1.5 rounded-lg bg-rose-600/10 border border-rose-500/30 text-rose-400 text-xs font-semibold flex items-center gap-1.5 hover:bg-rose-600/20 transition-all">
            ${icon('shieldAlert', 'w-3.5 h-3.5')}
            <span>Trigger Break-Glass</span>
          </button>
          <button class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
            Invite Staff Member
          </button>
        </div>
      </div>

      <!-- Staff Roster Table -->
      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium">
              <th class="px-4 py-2">Staff Member</th>
              <th class="px-4 py-2">Assigned Role</th>
              <th class="px-4 py-2">Security Status</th>
              <th class="px-4 py-2">Active Hardware</th>
              <th class="px-4 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-sovereign-border-dark">
            <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
              <td class="px-4 py-2">
                <div class="font-semibold text-stone-200">Omar Hameed</div>
                <div class="text-[10px] text-stone-400 font-mono">omar.hameed@edclipse.com</div>
              </td>
              <td class="px-4 py-2">
                <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-brand-500/10 text-brand-400 border border-brand-500/20 font-bold">PLATFORM_OWNER</span>
              </td>
              <td class="px-4 py-2">
                <span class="text-emerald-400 font-mono text-[11px] flex items-center gap-1">
                  ${icon('check', 'w-3.5 h-3.5')} Hardware MFA Enrolled
                </span>
              </td>
              <td class="px-4 py-2 text-stone-300 font-mono">Win11 Workstation (Active)</td>
              <td class="px-4 py-2 text-right">
                <span class="text-stone-500 text-[11px] font-mono">Permanent Invariant</span>
              </td>
            </tr>
            <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
              <td class="px-4 py-2">
                <div class="font-semibold text-stone-200">Zainab Tariq</div>
                <div class="text-[10px] text-stone-400 font-mono">zainab.tariq@edclipse.com</div>
              </td>
              <td class="px-4 py-2">
                <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-stone-800 text-stone-300">CONTENT_MANAGER</span>
              </td>
              <td class="px-4 py-2">
                <span class="text-emerald-400 font-mono text-[11px] flex items-center gap-1">
                  ${icon('check', 'w-3.5 h-3.5')} TOTP Active
                </span>
              </td>
              <td class="px-4 py-2 text-stone-300 font-mono">macOS Sonoma (Active)</td>
              <td class="px-4 py-2 text-right">
                <button class="text-brand-400 hover:underline">Edit Overrides</button>
              </td>
            </tr>
            <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
              <td class="px-4 py-2">
                <div class="font-semibold text-stone-200">Hamza Ali</div>
                <div class="text-[10px] text-stone-400 font-mono">hamza.ali@edclipse.com</div>
              </td>
              <td class="px-4 py-2">
                <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-stone-800 text-stone-300">SUPPORT_AGENT</span>
              </td>
              <td class="px-4 py-2">
                <span class="text-emerald-400 font-mono text-[11px] flex items-center gap-1">
                  ${icon('check', 'w-3.5 h-3.5')} TOTP Active
                </span>
              </td>
              <td class="px-4 py-2 text-stone-300 font-mono">Ubuntu Linux (Active)</td>
              <td class="px-4 py-2 text-right">
                <button class="text-brand-400 hover:underline">Edit Overrides</button>
              </td>
            </tr>
            <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
              <td class="px-4 py-2">
                <div class="font-semibold text-stone-200">Ayesha Malik</div>
                <div class="text-[10px] text-stone-400 font-mono">ayesha.malik@edclipse.com</div>
              </td>
              <td class="px-4 py-2">
                <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-stone-800 text-stone-300">FINANCE_ADMIN</span>
              </td>
              <td class="px-4 py-2">
                <span class="text-emerald-400 font-mono text-[11px] flex items-center gap-1">
                  ${icon('check', 'w-3.5 h-3.5')} Hardware Key Enrolled
                </span>
              </td>
              <td class="px-4 py-2 text-stone-300 font-mono">Win11 Desktop (Active)</td>
              <td class="px-4 py-2 text-right">
                <button class="text-brand-400 hover:underline">Edit Overrides</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    `;
  },

  renderUsers: function() {
    return `
    <div class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Student & Account Directory</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/users</span>
          </h1>
          <p class="text-xs text-stone-400">Filter students by status, view fixed billing residencies, and inspect 360 accounts.</p>
        </div>
        <div class="flex items-center gap-2">
          <input type="text" placeholder="Search by name, email, or user ID..." class="px-3 py-1.5 rounded-lg bg-surface-dark border border-sovereign-border-dark text-xs text-stone-200 w-64 focus:outline-none focus:border-brand-500">
        </div>
      </div>

      <!-- User Directory Table (DEC-020) -->
      <div class="rounded-xl border border-sovereign-border-dark bg-surface-dark overflow-hidden">
        <div class="p-3 border-b border-sovereign-border-dark flex items-center justify-between bg-surface-elevatedDark text-xs">
          <div class="flex items-center gap-2">
            <span class="font-semibold text-stone-200">Registered Students</span>
            <span class="text-stone-400 font-mono">(14,820 total)</span>
          </div>
          <div class="flex items-center gap-3">
            <button class="text-brand-400 font-medium">All (14,820)</button>
            <button class="text-stone-400 hover:text-white">Active (12,940)</button>
            <button class="text-stone-400 hover:text-white">Pending Wire (3)</button>
            <button class="text-stone-400 hover:text-white">Suspended (14)</button>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="h-9 border-b border-sovereign-border-dark bg-surface-elevatedDark/60 text-stone-400 font-medium">
                <th class="px-4 py-2">Student</th>
                <th class="px-4 py-2">Residency Currency</th>
                <th class="px-4 py-2 font-mono">Wallet</th>
                <th class="px-4 py-2">Current Tier</th>
                <th class="px-4 py-2">Account Status</th>
                <th class="px-4 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-sovereign-border-dark font-mono">
              ${data.users.map(u => `
                <tr class="h-10 hover:bg-surface-elevatedDark/40 transition-colors">
                  <td class="px-4 py-2 font-sans">
                    <div class="font-semibold text-stone-200">${u.name}</div>
                    <div class="text-[10px] text-stone-400 font-mono">${u.email}</div>
                  </td>
                  <td class="px-4 py-2 font-sans text-stone-300">
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-stone-800 text-stone-300">
                      ${u.residency} (${u.currency})
                    </span>
                  </td>
                  <td class="px-4 py-2 font-bold text-stone-100">${u.walletBalance}</td>
                  <td class="px-4 py-2 font-sans text-stone-300">${u.tier}</td>
                  <td class="px-4 py-2 font-sans">
                    <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${u.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-400' : u.status === 'PENDING_REVIEW' ? 'bg-amber-500/10 text-amber-400' : 'bg-rose-500/10 text-rose-400'}">
                      ${u.status}
                    </span>
                  </td>
                  <td class="px-4 py-2 text-right font-sans space-x-2">
                    <button onclick="openDrawer('user-360')" class="text-brand-400 hover:text-brand-300 font-medium">360 Inspector</button>
                    <button onclick="openModal('status-mutation')" class="text-stone-400 hover:text-white">Status</button>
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

  renderUserDetail: function() {
    return `
    <div class="space-y-6">
      <div class="flex items-center justify-between border-b border-sovereign-border-dark pb-4">
        <div class="flex items-center gap-3">
          <button onclick="switchView('users')" class="p-2 rounded-lg bg-surface-dark border border-sovereign-border-dark hover:bg-surface-elevatedDark text-stone-300">
            ${icon('chevronRight', 'w-4 h-4 rotate-180')}
          </button>
          <div>
            <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
              <span>Amina Khan</span>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400">ACTIVE STUDENT</span>
            </h1>
            <p class="text-xs text-stone-400 font-mono">usr_pk_98124 • Registered Sep 14, 2026</p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="openModal('status-mutation')" class="px-3 py-1.5 rounded-lg bg-surface-dark border border-sovereign-border-dark text-xs text-stone-300 hover:text-white">
            Mutate Status
          </button>
          <button onclick="openDrawer('user-360')" class="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold btn-specular">
            Slide-Over Inspector
          </button>
        </div>
      </div>

      <!-- 360 User Cards Grid -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
        <!-- Col 1: Identity & Security -->
        <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-4">
          <h2 class="text-sm font-semibold text-stone-200">Identity & Hardware MFA</h2>
          <div class="space-y-2.5 font-mono">
            <div class="flex justify-between p-2 rounded-lg bg-surface-elevatedDark">
              <span class="text-stone-400">Billing Residency:</span>
              <span class="text-stone-200 font-bold">PAKISTAN (PKR ₨)</span>
            </div>
            <div class="flex justify-between p-2 rounded-lg bg-surface-elevatedDark">
              <span class="text-stone-400">MFA TOTP:</span>
              <span class="text-emerald-400 font-bold">ENROLLED</span>
            </div>
            <div class="flex justify-between p-2 rounded-lg bg-surface-elevatedDark">
              <span class="text-stone-400">Active Sessions:</span>
              <span class="text-stone-200">2 Devices (Win11, Android)</span>
            </div>
            <div class="flex justify-between p-2 rounded-lg bg-surface-elevatedDark">
              <span class="text-stone-400">Last IP Address:</span>
              <span class="text-stone-200">182.180.124.90 (Lahore, PK)</span>
            </div>
          </div>
        </div>

        <!-- Col 2: Financial Wallet -->
        <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-4">
          <h2 class="text-sm font-semibold text-stone-200">Wallet & Subscriptions</h2>
          <div class="space-y-2.5 font-mono">
            <div class="flex justify-between p-2 rounded-lg bg-surface-elevatedDark">
              <span class="text-stone-400">Authoritative Balance:</span>
              <span class="text-emerald-400 font-bold text-sm">₨ 4,500</span>
            </div>
            <div class="flex justify-between p-2 rounded-lg bg-surface-elevatedDark">
              <span class="text-stone-400">Active Membership:</span>
              <span class="text-brand-400 font-bold">Starter (30-Day)</span>
            </div>
            <div class="flex justify-between p-2 rounded-lg bg-surface-elevatedDark">
              <span class="text-stone-400">Cycle Expires:</span>
              <span class="text-stone-200">Nov 13, 2026 (22 days left)</span>
            </div>
            <div class="flex justify-between p-2 rounded-lg bg-surface-elevatedDark">
              <span class="text-stone-400">Course Tokens:</span>
              <span class="text-stone-200">1 Token Remaining</span>
            </div>
          </div>
        </div>

        <!-- Col 3: Course Enrollments -->
        <div class="p-5 rounded-2xl bg-surface-dark border border-sovereign-border-dark space-y-4">
          <h2 class="text-sm font-semibold text-stone-200">Enrolled Courses (3)</h2>
          <div class="space-y-2 text-xs">
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark">
              <div class="font-semibold text-stone-200">Enterprise Next.js 15</div>
              <div class="text-[10px] text-stone-400 font-mono">78% completed • Active</div>
            </div>
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark">
              <div class="font-semibold text-stone-200">PostgreSQL 16 High-Throughput</div>
              <div class="text-[10px] text-stone-400 font-mono">92% completed • Active</div>
            </div>
            <div class="p-2.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark">
              <div class="font-semibold text-stone-200">Sovereign UI Design Systems</div>
              <div class="text-[10px] text-stone-400 font-mono">41% completed • Active</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    `;
  },

  renderSupport: function() {
    return `
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-bold text-stone-100 flex items-center gap-2">
            <span>Staff Support Console & SLA Incident Management</span>
            <span class="px-2 py-0.5 text-[10px] font-mono bg-brand-500/10 text-brand-400 rounded-md border border-brand-500/20">/admin/support</span>
          </h1>
          <p class="text-xs text-stone-400">Direct student support conversations, internal staff notes, and automatic 5-hour attachment purge.</p>
        </div>
        <div class="flex items-center gap-2">
          <span class="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 font-mono text-xs border border-emerald-500/20">
            SLA Standard: 100% Met
          </span>
        </div>
      </div>

      <!-- Support Console 2-Column Interface -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5 h-[620px]">
        <!-- Left: Ticket Queue (1 Col) -->
        <div class="rounded-2xl border border-sovereign-border-dark bg-surface-dark flex flex-col overflow-hidden">
          <div class="p-3 border-b border-sovereign-border-dark bg-surface-elevatedDark flex items-center justify-between text-xs">
            <span class="font-semibold text-stone-200">Active Ticket Queue</span>
            <span class="text-[10px] font-mono text-amber-400">2 Priority</span>
          </div>
          <div class="flex-1 overflow-y-auto divide-y divide-sovereign-border-dark">
            ${data.supportTickets.map((t, idx) => `
              <div class="p-3.5 hover:bg-surface-elevatedDark/60 transition-colors cursor-pointer ${idx === 0 ? 'bg-surface-elevatedDark border-l-2 border-brand-500' : ''}">
                <div class="flex items-center justify-between text-xs mb-1">
                  <span class="font-semibold text-stone-200 truncate">${t.studentName}</span>
                  <span class="font-mono text-[10px] text-amber-400">SLA: ${t.slaTimeLeft}</span>
                </div>
                <div class="text-xs text-stone-300 font-medium truncate">${t.subject}</div>
                <div class="flex items-center justify-between text-[11px] text-stone-400 mt-2 font-mono">
                  <span>${t.reference}</span>
                  <span class="px-1.5 py-0.5 rounded text-[10px] bg-brand-500/10 text-brand-400">${t.status}</span>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Right: Active Thread & 360 Student Context (2 Cols) -->
        <div class="lg:col-span-2 rounded-2xl border border-sovereign-border-dark bg-surface-dark flex flex-col overflow-hidden">
          <!-- Ticket Header -->
          <div class="p-4 border-b border-sovereign-border-dark bg-surface-elevatedDark flex items-center justify-between">
            <div>
              <div class="font-bold text-sm text-stone-200">Wire transfer submission receipt verification</div>
              <div class="text-xs text-stone-400 font-mono">Hassan Raza • TIC-88192 • Pakistan Residency (PKR)</div>
            </div>
            <div class="flex items-center gap-2">
              <button onclick="openModal('wire-review')" class="px-3 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-xs font-semibold border border-amber-500/30">
                View Receipt
              </button>
              <button class="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold">
                Resolve Ticket
              </button>
            </div>
          </div>

          <!-- Message Thread -->
          <div class="flex-1 p-4 overflow-y-auto space-y-3.5 text-xs">
            <div class="p-3.5 rounded-xl bg-surface-elevatedDark border border-sovereign-border-dark max-w-lg space-y-1">
              <div class="flex items-center justify-between text-[11px] text-stone-400 font-mono">
                <span class="font-bold text-stone-200">Hassan Raza (Student)</span>
                <span>42 mins ago</span>
              </div>
              <p class="text-stone-300 leading-relaxed font-sans">
                Hello team, I transferred PKR 8,500 via Meezan app this morning for Plus tier. I uploaded the screenshot. Could you please review and activate my account?
              </p>
            </div>

            <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 max-w-md mx-auto text-center space-y-1">
              <div class="text-[11px] font-mono text-amber-400 font-bold">INTERNAL STAFF NOTE (Private)</div>
              <p class="text-[11px] text-amber-300 font-sans">
                Wire reference MEZN-PK-9812401 checked against Meezan Business Portal. Pending final click in payments view.
              </p>
            </div>
          </div>

          <!-- Reply Composer -->
          <div class="p-3 border-t border-sovereign-border-dark bg-surface-elevatedDark space-y-2">
            <div class="flex items-center justify-between text-[11px] text-stone-400">
              <span class="flex items-center gap-1.5">
                <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span>Replying as Staff Support Agent</span>
              </span>
              <span>Attachment purge policy: 5 hrs post-resolution</span>
            </div>
            <div class="flex items-center gap-2">
              <input type="text" placeholder="Type response to student..." class="flex-1 px-3 py-2 rounded-lg bg-[#09090d] border border-sovereign-border-dark text-xs text-stone-200 focus:outline-none focus:border-brand-500">
              <button class="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex items-center gap-1.5 btn-specular">
                ${icon('send', 'w-3.5 h-3.5')}
                <span>Send</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    `;
  }
};
