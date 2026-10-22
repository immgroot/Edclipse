const fs = require('fs');
const path = require('path');

const { icon } = require('./batch5_data/icons');
const { PERSONAS, ROUTE_CAPABILITIES } = require('./batch5_data/personas');
const v1 = require('./batch5_data/viewsPart1');
const v2 = require('./batch5_data/viewsPart2');
const v3 = require('./batch5_data/viewsPart3');

const outputPath = path.resolve(__dirname, '../prototypes/phase-2-8-batch-5/index.html');

console.log("Assembling Phase 2.8 Batch 5 Admin & Staff Console Prototype HTML...");

const html = `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Edclipse — Sovereign Amethyst Web Administration & Staff Console (Phase 2.8 Batch 5)</title>
  <!-- Tailwind CSS CDN -->
  <script src="https://cdn.tailwindcss.com"></script>
  <script>
    tailwind.config = {
      darkMode: 'class',
      theme: {
        extend: {
          colors: {
            brand: {
              50: '#f5f3ff',
              100: '#ede9fe',
              200: '#ddd6fe',
              300: '#c4b5fd',
              400: '#a78bfa',
              500: '#8b5cf6',
              600: '#7c3aed',
              700: '#6d28d9',
              800: '#5b21b6',
              900: '#4c1d95',
              950: '#2e1065',
            },
            canvas: {
              dark: '#09090d',
              light: '#f9f8f6'
            },
            surface: {
              dark: '#12121a',
              light: '#ffffff',
              elevatedDark: '#181824',
              elevatedLight: '#f2efe9'
            },
            'sovereign-border': {
              dark: '#272732',
              light: '#e7e5e4'
            }
          },
          fontFamily: {
            sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
            mono: ['JetBrains Mono', 'Fira Code', 'monospace']
          }
        }
      }
    };
  </script>
  <style>
    * {
      transition: background-color 0.15s ease, border-color 0.15s ease;
    }
    .no-scrollbar::-webkit-scrollbar {
      display: none;
    }
    .no-scrollbar {
      -ms-overflow-style: none;
      scrollbar-width: none;
    }
    .btn-specular {
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 2px 6px rgba(109, 40, 217, 0.28);
    }
    .modal-backdrop {
      background: rgba(9, 9, 13, 0.8);
      backdrop-filter: blur(8px);
    }
    @keyframes slideLeft {
      from { transform: translateX(100%); }
      to { transform: translateX(0); }
    }
    .animate-slide-left {
      animation: slideLeft 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    /* Light Mode Overrides */
    html:not(.dark) {
      background-color: #f9f8f6;
      color: #1c1917;
    }
    html:not(.dark) .bg-canvas-dark {
      background-color: #f9f8f6 !important;
    }
    html:not(.dark) .bg-surface-dark {
      background-color: #ffffff !important;
    }
    html:not(.dark) .bg-surface-elevatedDark {
      background-color: #f5f4f0 !important;
    }
    html:not(.dark) .border-sovereign-border-dark {
      border-color: #e7e5e4 !important;
    }
    html:not(.dark) .text-stone-100 {
      color: #1c1917 !important;
    }
    html:not(.dark) .text-stone-200 {
      color: #292524 !important;
    }
    html:not(.dark) .text-stone-300 {
      color: #44403c !important;
    }
    html:not(.dark) .text-stone-400 {
      color: #78716c !important;
    }
  </style>
</head>
<body class="bg-canvas-dark text-stone-100 font-sans antialiased min-h-screen flex">

  <!-- ========================================================================= -->
  <!-- SIDEBAR NAVIGATION (Collapsible on mobile/tablet) -->
  <!-- ========================================================================= -->
  <aside id="admin-sidebar" class="w-64 border-r border-sovereign-border-dark bg-surface-dark flex flex-col justify-between shrink-0 h-screen sticky top-0 z-30 transition-all select-none">
    
    <!-- Top Branding & Platform Badge -->
    <div class="p-4 border-b border-sovereign-border-dark flex items-center justify-between">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-600 to-brand-800 text-white flex items-center justify-center font-bold font-mono text-sm shadow-md">
          ED
        </div>
        <div>
          <div class="font-bold text-xs tracking-wider text-stone-100">EDCLIPSE ADMIN</div>
          <div class="text-[10px] font-mono text-brand-400">STAFF & RBAC 4.0</div>
        </div>
      </div>
      <button onclick="toggleSidebarCollapse()" class="p-1 rounded text-stone-400 hover:text-white hidden lg:block">
        ${icon('chevronRight', 'w-4 h-4')}
      </button>
    </div>

    <!-- Scrollable Navigation Items -->
    <div class="flex-1 overflow-y-auto px-3 py-4 space-y-5 no-scrollbar text-xs">
      
      <!-- Section 1: Overview -->
      <div class="space-y-1">
        <div class="px-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">Overview</div>
        <button onclick="switchView('dashboard')" data-nav="dashboard" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('dashboard', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Dashboard</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('progress')" data-nav="progress" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('progress', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Student Progress</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
      </div>

      <!-- Section 2: Learning Content -->
      <div class="space-y-1">
        <div class="px-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">Learning Content</div>
        <button onclick="switchView('courses')" data-nav="courses" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('courses', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Courses</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('content')" data-nav="content" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('content', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Curriculum Studio</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('homepage')" data-nav="homepage" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('homepage', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Homepage Editor</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('faq')" data-nav="faq" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('faq', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>FAQ / Help Center</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('tracks')" data-nav="tracks" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('tracks', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Career Tracks (Ret.)</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
      </div>

      <!-- Section 3: Commerce & Billing -->
      <div class="space-y-1">
        <div class="px-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">Commerce & Billing</div>
        <button onclick="switchView('payments')" data-nav="payments" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('payments', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Orders & Payments</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('membership-tiers')" data-nav="membership-tiers" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('tiers', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Membership Tiers</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('access-matrix')" data-nav="access-matrix" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('matrix', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Access Matrix</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('offers')" data-nav="offers" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('offers', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Offers & Promos</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('rewards')" data-nav="rewards" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('rewards', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Rewards & Loyalty</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
      </div>

      <!-- Section 4: Users & Staff -->
      <div class="space-y-1">
        <div class="px-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">Users & Staff</div>
        <button onclick="switchView('users')" data-nav="users" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('users', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Users & Accounts</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('user-detail')" data-nav="user-detail" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('eye', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>360 User Inspector</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('platform-team')" data-nav="platform-team" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('team', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Staff & Permissions</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
      </div>

      <!-- Section 5: Support -->
      <div class="space-y-1">
        <div class="px-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">Support Desk</div>
        <button onclick="switchView('support')" data-nav="support" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('support', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Support Console</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
      </div>

      <!-- Section 6: Audit & Security -->
      <div class="space-y-1">
        <div class="px-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">Audit & Security</div>
        <button onclick="switchView('audit')" data-nav="audit" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('audit', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Central Audit Log</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('trial-reviews')" data-nav="trial-reviews" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('trials', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Trial Security Queue</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('claim-owner')" data-nav="claim-owner" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('claim', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Owner Claim (Protected)</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
      </div>

      <!-- Section 7: System -->
      <div class="space-y-1">
        <div class="px-2 text-[10px] font-bold uppercase tracking-wider text-stone-400">System</div>
        <button onclick="switchView('health')" data-nav="health" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('health', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Platform Health</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('settings')" data-nav="settings" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('settings', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Platform Settings</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
        <button onclick="switchView('features')" data-nav="features" class="nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-stone-300 hover:bg-surface-elevatedDark hover:text-white transition-colors">
          <span class="flex items-center gap-2.5">
            ${icon('features', 'w-4 h-4 text-stone-400 nav-icon')}
            <span>Feature Controls</span>
          </span>
          <span class="lock-pill hidden">${icon('lock', 'w-3 h-3 text-stone-400')}</span>
        </button>
      </div>

    </div>

    <!-- Bottom System Status -->
    <div class="p-3 border-t border-sovereign-border-dark bg-surface-elevatedDark/40 text-[11px] flex items-center justify-between">
      <div class="flex items-center gap-2">
        <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
        <span class="font-mono text-stone-300">v1.19.0 (DB: 2.4ms)</span>
      </div>
      <span class="text-stone-400 font-mono text-[10px]">Contabo VPS</span>
    </div>
  </aside>

  <!-- ========================================================================= -->
  <!-- MAIN WORKSPACE CONTENT AREA -->
  <!-- ========================================================================= -->
  <main class="flex-1 flex flex-col min-w-0 min-h-screen overflow-x-hidden">
    
    <!-- Top Bar: Global Search, Persona Switcher, Trimodal Theme -->
    <header class="h-14 border-b border-sovereign-border-dark bg-surface-dark px-4 sm:px-6 flex items-center justify-between shrink-0 sticky top-0 z-20">
      
      <!-- Left: Mobile Menu Toggle & Command Palette Trigger -->
      <div class="flex items-center gap-3">
        <button onclick="toggleMobileSidebar()" class="p-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-300 lg:hidden">
          ${icon('dashboard', 'w-4 h-4')}
        </button>
        <button onclick="openModal('command-palette')" class="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-400 text-xs hover:text-stone-200 transition-colors">
          ${icon('search', 'w-3.5 h-3.5')}
          <span class="hidden sm:inline">Quick Jump (Ctrl+K)...</span>
          <span class="sm:hidden">Search</span>
          <span class="px-1.5 py-0.5 rounded bg-black/40 text-[10px] font-mono hidden sm:inline">⌘K</span>
        </button>
      </div>

      <!-- Right: Persona Switcher, Theme Toggle & User Avatar -->
      <div class="flex items-center gap-3">
        
        <!-- Persona Switcher (RBAC 4.0 Simulation) -->
        <div class="flex items-center gap-1.5 bg-surface-elevatedDark px-2.5 py-1 rounded-lg border border-sovereign-border-dark text-xs">
          <span class="text-[10px] text-stone-400 uppercase font-mono hidden sm:inline">Persona:</span>
          <select id="persona-selector" onchange="changePersona(this.value)" class="bg-transparent font-semibold text-brand-400 focus:outline-none cursor-pointer">
            <option value="OWNER" class="bg-surface-dark text-stone-200">Platform Owner (Omar Hameed)</option>
            <option value="CONTENT_LEAD" class="bg-surface-dark text-stone-200">Content Lead (Zainab Tariq)</option>
            <option value="SUPPORT_AGENT" class="bg-surface-dark text-stone-200">Support Agent (Hamza Ali)</option>
            <option value="FINANCE_ADMIN" class="bg-surface-dark text-stone-200">Finance Controller (Ayesha Malik)</option>
          </select>
        </div>

        <!-- Trimodal Theme Toggle -->
        <button onclick="toggleTheme()" class="p-1.5 rounded-lg bg-surface-elevatedDark border border-sovereign-border-dark text-stone-400 hover:text-stone-200 transition-colors" title="Toggle Theme">
          <span id="theme-icon">${icon('sun', 'w-4 h-4')}</span>
        </button>

        <!-- User Profile Pill -->
        <div class="flex items-center gap-2 pl-2 border-l border-sovereign-border-dark">
          <div id="user-avatar" class="w-7 h-7 rounded-lg bg-brand-600 text-white font-bold text-xs flex items-center justify-center font-mono shadow-xs">
            OH
          </div>
          <div class="hidden md:block text-left text-xs leading-tight">
            <div id="user-name" class="font-bold text-stone-200">Omar Hameed</div>
            <div id="user-role" class="text-[10px] text-brand-400 font-mono">OWNER (Master)</div>
          </div>
        </div>
      </div>
    </header>

    <!-- Content Viewport -->
    <div class="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
      
      <!-- RBAC 4.0 Locked Banner (Visible when route capability denied) -->
      <div id="rbac-lock-banner" class="hidden mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1 animate-fade-in">
        <div class="flex items-center gap-2 font-bold text-amber-400">
          ${icon('lock', 'w-4 h-4')}
          <span>Capability Restricted: DENIED ≠ DISAPPEARED (Edclipse RBAC 4.0)</span>
        </div>
        <p class="text-amber-300/80 leading-relaxed">
          Your current active persona (<span id="lock-persona-name" class="font-mono font-bold">Content Lead</span>) lacks the effective capability <code id="lock-required-cap" class="px-1.5 py-0.5 rounded bg-amber-500/20 font-mono text-amber-200 font-bold">commerce.payments.enter</code>. The interface below is locked in read-only audit inspection.
        </p>
      </div>

      <!-- Route Views Container -->
      <div id="view-container">
        <!-- 1. Executive Dashboard -->
        <div id="view-dashboard" class="admin-view">${v1.renderDashboard()}</div>
        <!-- 2. Student Progress -->
        <div id="view-progress" class="admin-view hidden">${v1.renderProgress()}</div>
        <!-- 3. Course Catalog -->
        <div id="view-courses" class="admin-view hidden">${v1.renderCourses()}</div>
        <!-- 4. Curriculum Studio -->
        <div id="view-content" class="admin-view hidden">${v1.renderContent()}</div>
        <!-- 5. Homepage Editor -->
        <div id="view-homepage" class="admin-view hidden">${v1.renderHomepage()}</div>
        <!-- 6. FAQ Administration -->
        <div id="view-faq" class="admin-view hidden">${v1.renderFaq()}</div>
        <!-- 7. Career Tracks -->
        <div id="view-tracks" class="admin-view hidden">${v1.renderTracks()}</div>
        <!-- 8. Payments Ledger -->
        <div id="view-payments" class="admin-view hidden">${v2.renderPayments()}</div>
        <!-- 9. Membership Tiers -->
        <div id="view-membership-tiers" class="admin-view hidden">${v1.renderTiers()}</div>
        <!-- 10. Access Matrix -->
        <div id="view-access-matrix" class="admin-view hidden">${v2.renderAccessMatrix()}</div>
        <!-- 11. Offers & Promos -->
        <div id="view-offers" class="admin-view hidden">${v1.renderOffers()}</div>
        <!-- 12. Rewards & Loyalty -->
        <div id="view-rewards" class="admin-view hidden">${v3.renderRewards()}</div>
        <!-- 13. Student Directory -->
        <div id="view-users" class="admin-view hidden">${v2.renderUsers()}</div>
        <!-- 14. 360 User Inspector -->
        <div id="view-user-detail" class="admin-view hidden">${v2.renderUserDetail()}</div>
        <!-- 15. Staff & Permissions -->
        <div id="view-platform-team" class="admin-view hidden">${v2.renderPlatformTeam()}</div>
        <!-- 16. Support Console -->
        <div id="view-support" class="admin-view hidden">${v2.renderSupport()}</div>
        <!-- 17. Audit Logs -->
        <div id="view-audit" class="admin-view hidden">${v3.renderAudit()}</div>
        <!-- 18. Trial Reviews -->
        <div id="view-trial-reviews" class="admin-view hidden">${v3.renderTrialReviews()}</div>
        <!-- 19. Claim Owner -->
        <div id="view-claim-owner" class="admin-view hidden">${v3.renderClaimOwner()}</div>
        <!-- 20. Platform Health -->
        <div id="view-health" class="admin-view hidden">${v3.renderHealth()}</div>
        <!-- 21. Platform Settings -->
        <div id="view-settings" class="admin-view hidden">${v2.renderSettings()}</div>
        <!-- 22. Feature Controls -->
        <div id="view-features" class="admin-view hidden">${v3.renderFeatures()}</div>
      </div>

    </div>
  </main>

  <!-- ========================================================================= -->
  <!-- MODALS & DRAWERS -->
  <!-- ========================================================================= -->
  ${v3.renderModalsAndDrawers()}

  <!-- ========================================================================= -->
  <!-- CLIENT JAVASCRIPT CONTROLLERS -->
  <!-- ========================================================================= -->
  <script>
    const PERSONAS_DATA = ${JSON.stringify(PERSONAS)};
    const ROUTE_CAPS = ${JSON.stringify(ROUTE_CAPABILITIES)};

    let currentPersona = 'OWNER';
    let currentView = 'dashboard';
    let currentTheme = 'dark';

    function switchView(viewId) {
      currentView = viewId;
      document.querySelectorAll('.admin-view').forEach(el => el.classList.add('hidden'));
      const activeEl = document.getElementById('view-' + viewId);
      if (activeEl) {
        activeEl.classList.remove('hidden');
      }

      // Update active nav button
      document.querySelectorAll('.nav-item').forEach(el => {
        if (el.getAttribute('data-nav') === viewId) {
          el.classList.add('bg-brand-600/10', 'text-brand-400', 'font-semibold');
          el.classList.remove('text-stone-300');
        } else {
          el.classList.remove('bg-brand-600/10', 'text-brand-400', 'font-semibold');
          el.classList.add('text-stone-300');
        }
      });

      evaluateCapabilityLock();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function evaluateCapabilityLock() {
      const requiredCap = ROUTE_CAPS[currentView];
      const persona = PERSONAS_DATA[currentPersona];
      const isAllowed = persona.capabilities.includes(requiredCap);
      const lockBanner = document.getElementById('rbac-lock-banner');
      const viewContainer = document.getElementById('view-container');

      if (!isAllowed) {
        lockBanner.classList.remove('hidden');
        document.getElementById('lock-persona-name').innerText = persona.role;
        document.getElementById('lock-required-cap').innerText = requiredCap;
        viewContainer.classList.add('opacity-40', 'pointer-events-none', 'select-none');
      } else {
        lockBanner.classList.add('hidden');
        viewContainer.classList.remove('opacity-40', 'pointer-events-none', 'select-none');
      }

      // Update sidebar lock icons
      document.querySelectorAll('.nav-item').forEach(el => {
        const route = el.getAttribute('data-nav');
        const cap = ROUTE_CAPS[route];
        const allowed = persona.capabilities.includes(cap);
        const lockPill = el.querySelector('.lock-pill');
        if (lockPill) {
          if (!allowed) {
            lockPill.classList.remove('hidden');
            el.classList.add('opacity-60');
          } else {
            lockPill.classList.add('hidden');
            el.classList.remove('opacity-60');
          }
        }
      });
    }

    function changePersona(personaKey) {
      currentPersona = personaKey;
      const persona = PERSONAS_DATA[personaKey];
      document.getElementById('user-avatar').innerText = persona.avatar;
      document.getElementById('user-name').innerText = persona.name;
      document.getElementById('user-role').innerText = persona.badge;
      evaluateCapabilityLock();
    }

    function setPersona(personaKey) {
      document.getElementById('persona-selector').value = personaKey;
      changePersona(personaKey);
    }

    function toggleTheme() {
      setTheme(currentTheme === 'dark' ? 'light' : 'dark');
    }

    function setTheme(theme) {
      currentTheme = theme;
      const htmlEl = document.documentElement;
      const themeIcon = document.getElementById('theme-icon');
      if (theme === 'dark') {
        htmlEl.classList.add('dark');
        themeIcon.innerHTML = \`${icon('sun', 'w-4 h-4')}\`;
      } else {
        htmlEl.classList.remove('dark');
        themeIcon.innerHTML = \`${icon('moon', 'w-4 h-4')}\`;
      }
    }

    function openModal(modalId) {
      const m = document.getElementById('modal-' + modalId);
      if (m) m.classList.remove('hidden');
    }

    function closeModal(modalId) {
      const m = document.getElementById('modal-' + modalId);
      if (m) m.classList.add('hidden');
    }

    function openDrawer(drawerId) {
      const d = document.getElementById('drawer-' + drawerId);
      if (d) d.classList.remove('hidden');
    }

    function closeDrawer(drawerId) {
      const d = document.getElementById('drawer-' + drawerId);
      if (d) d.classList.add('hidden');
    }

    function refreshData() {
      console.log('Telemetry refreshed.');
    }

    function toggleSidebarCollapse() {
      const sb = document.getElementById('admin-sidebar');
      sb.classList.toggle('w-64');
      sb.classList.toggle('w-16');
    }

    function toggleMobileSidebar() {
      const sb = document.getElementById('admin-sidebar');
      sb.classList.toggle('hidden');
    }

    // Keyboard shortcut for Command Palette
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        openModal('command-palette');
        setTimeout(() => document.getElementById('command-search')?.focus(), 50);
      }
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.add('hidden'));
        document.querySelectorAll('[id^="drawer-"]').forEach(d => d.classList.add('hidden'));
      }
    });

    // Initialize default view
    switchView('dashboard');
  </script>
</body>
</html>
`;

fs.writeFileSync(outputPath, html, 'utf8');
console.log(`[SUCCESS] Phase 2.8 Batch 5 Prototype generated at: ${outputPath}`);
