const fs = require('fs');
const path = require('path');

const icons = require('./batch6_data/icons');
const mockData = require('./batch6_data/mockData');
const views1 = require('./batch6_data/viewsPart1');
const views2 = require('./batch6_data/viewsPart2');
const views3 = require('./batch6_data/viewsPart3');

const htmlContent = `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Edclipse Desktop Control Center — Sovereign Amethyst Prototype</title>
  <!-- Tailwind CSS CDN -->
  <script src="https://cdn.tailwindcss.com"></script>
  <script>
    tailwind.config = {
      darkMode: 'class',
      theme: {
        extend: {
          colors: {
            brand: {
              DEFAULT: '#8b5cf6',
              hover: '#7c3aed',
              dark: '#6d28d9',
              light: '#a78bfa'
            }
          }
        }
      }
    };
  </script>
  <style>
    /* Windows 11 Desktop Stylings */
    ::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    ::-webkit-scrollbar-track {
      background: transparent;
    }
    ::-webkit-scrollbar-thumb {
      background: rgba(139, 92, 246, 0.2);
      border-radius: 9999px;
    }
    ::-webkit-scrollbar-thumb:hover {
      background: rgba(139, 92, 246, 0.4);
    }
    .drag-region {
      -webkit-app-region: drag;
      user-select: none;
    }
    .no-drag {
      -webkit-app-region: no-drag;
    }
  </style>
</head>
<body class="bg-[#09090d] text-stone-100 font-sans antialiased overflow-hidden select-none h-screen flex flex-col transition-colors duration-200">

  <!-- ========================================================================= -->
  <!-- 1. WINDOWS 11 CUSTOM FRAMELESS TITLE BAR                                   -->
  <!-- ========================================================================= -->
  <header id="desktopTitleBar" class="h-10 bg-[#0d0d14] dark:bg-[#0d0d14] light:bg-[#f4f4f5] border-b border-white/10 dark:border-white/10 light:border-black/10 flex items-center justify-between px-3 z-30 drag-region">
    <!-- Left: Brand Symbol & Active View Title -->
    <div class="flex items-center gap-3 no-drag">
      <div class="flex items-center gap-2">
        ${icons.logo}
        <span class="text-xs font-bold tracking-wider font-mono text-stone-200">EDCLIPSE DESKTOP</span>
      </div>
      <span class="text-stone-600 text-xs">•</span>
      <span id="activeViewTitle" class="text-xs font-medium text-purple-400">Dashboard & Operational Overview</span>
    </div>

    <!-- Center: System Status Beacons -->
    <div class="hidden md:flex items-center gap-4 text-[11px] font-mono no-drag">
      <div id="connectionBeacon" class="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
        <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
        <span id="connectionText">ONLINE (WATCHDOG 60s)</span>
      </div>
      <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300 border border-purple-500/20">
        <span>RTX 5080 (16GB)</span>
      </div>
    </div>

    <!-- Right: Controls, Theme, Identity & Windows Buttons -->
    <div class="flex items-center gap-2 no-drag">
      <!-- Resolution Quick Switcher -->
      <select id="windowSizeSelector" onchange="switchWindowPreset(this.value)" class="bg-stone-900 border border-white/10 rounded px-1.5 py-0.5 text-[10px] font-mono text-stone-300 focus:outline-none">
        <option value="1440">Standard Desktop (1440px)</option>
        <option value="1920">Widescreen (1920px)</option>
        <option value="1024">Compact (1024px)</option>
      </select>

      <!-- Theme Switcher -->
      <button onclick="toggleTheme()" class="p-1.5 rounded hover:bg-stone-800 text-stone-400 hover:text-stone-200 transition" title="Toggle Theme">
        <span class="dark:hidden">${icons.moon}</span>
        <span class="hidden dark:inline">${icons.sun}</span>
      </button>

      <!-- Staff Profile Pill -->
      <div class="flex items-center gap-1.5 px-2 py-0.5 rounded bg-purple-950/60 border border-purple-500/30 text-purple-300 text-xs">
        <span class="w-1.5 h-1.5 rounded-full bg-purple-400"></span>
        <span class="font-medium text-[11px]">Omar M. (Founder)</span>
      </div>

      <!-- Windows Native Window Buttons -->
      <div class="flex items-center ml-2 border-l border-white/10 pl-2">
        <button class="w-7 h-7 flex items-center justify-center hover:bg-white/10 text-stone-400 hover:text-white transition" title="Minimize">${icons.minus}</button>
        <button class="w-7 h-7 flex items-center justify-center hover:bg-white/10 text-stone-400 hover:text-white transition" title="Maximize">${icons.square}</button>
        <button onclick="alert('Simulation: Native window close prevented in prototype')" class="w-7 h-7 flex items-center justify-center hover:bg-red-600 text-stone-400 hover:text-white transition" title="Close">${icons.x}</button>
      </div>
    </div>
  </header>

  <!-- ========================================================================= -->
  <!-- 2. MAIN APPLICATION WORKSPACE (SIDEBAR + CONTENT CANVAS)                   -->
  <!-- ========================================================================= -->
  <div class="flex-1 flex overflow-hidden">

    <!-- Collapsible Sidebar Navigation Rail -->
    <aside id="desktopSidebar" class="w-60 bg-[#0d0d14] border-r border-white/10 flex flex-col justify-between transition-all duration-200 z-20 flex-shrink-0">
      <div class="overflow-y-auto flex-1 p-3 space-y-4">

        <!-- Search / Quick Nav Button -->
        <button onclick="openModal('quickNavModal')" class="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 border border-white/5 flex items-center justify-between text-xs transition">
          <span class="flex items-center gap-2">${icons.search} <span class="sidebar-label">Jump to view...</span></span>
          <kbd class="px-1.5 py-0.2 rounded bg-stone-800 text-[10px] font-mono sidebar-label">Ctrl+K</kbd>
        </button>

        <!-- GROUP 1: HOME & ACTIVITY -->
        <div>
          <div class="text-[10px] font-bold text-stone-500 uppercase tracking-wider px-2 mb-1.5 sidebar-label">Home & Activity</div>
          <nav class="space-y-0.5">
            <button onclick="switchView('overview')" id="nav_overview" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.layoutDashboard} <span class="sidebar-label">Dashboard</span>
            </button>
            <button onclick="switchView('activity')" id="nav_activity" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.activity} <span class="sidebar-label">Activity Feed</span>
            </button>
          </nav>
        </div>

        <!-- GROUP 2: CONTENT & VIDEO -->
        <div>
          <div class="text-[10px] font-bold text-stone-500 uppercase tracking-wider px-2 mb-1.5 sidebar-label">Content & Video</div>
          <nav class="space-y-0.5">
            <button onclick="switchView('curriculum')" id="nav_curriculum" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.bookOpen} <span class="sidebar-label">All Courses</span>
            </button>
            <button onclick="switchView('videos')" id="nav_videos" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.video} <span class="sidebar-label">Media Library</span>
            </button>
            <button onclick="switchView('workspace')" id="nav_workspace" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.folderTree} <span class="sidebar-label">Course Workspace</span>
            </button>
            <button onclick="switchView('importer')" id="nav_importer" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.folderInput} <span class="sidebar-label">Smart Importer</span>
            </button>
          </nav>
        </div>

        <!-- GROUP 3: LOCAL AI STUDIO -->
        <div>
          <div class="text-[10px] font-bold text-stone-500 uppercase tracking-wider px-2 mb-1.5 sidebar-label">Local AI Studio</div>
          <nav class="space-y-0.5">
            <button onclick="switchView('studio')" id="nav_studio" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between text-stone-300 hover:bg-white/5 transition">
              <span class="flex items-center gap-2.5">${icons.subtitles} <span class="sidebar-label">Subtitle Studio</span></span>
              <span class="px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 text-[10px] font-mono sidebar-label">RTX 5080</span>
            </button>
            <button onclick="switchView('queue')" id="nav_queue" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between text-stone-300 hover:bg-white/5 transition">
              <span class="flex items-center gap-2.5">${icons.listOrdered} <span class="sidebar-label">Batch Queue</span></span>
              <span class="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 text-[10px] font-mono sidebar-label">4</span>
            </button>
            <button onclick="switchView('models')" id="nav_models" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.layers} <span class="sidebar-label">Model Manager</span>
            </button>
            <button onclick="switchView('history')" id="nav_history" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.clock} <span class="sidebar-label">Transcription History</span>
            </button>
          </nav>
        </div>

        <!-- GROUP 4: PLATFORM OPERATIONS -->
        <div>
          <div class="text-[10px] font-bold text-stone-500 uppercase tracking-wider px-2 mb-1.5 sidebar-label">Platform Operations</div>
          <nav class="space-y-0.5">
            <button onclick="switchView('support')" id="nav_support" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.lifeBuoy} <span class="sidebar-label">Support Desk</span>
            </button>
            <button onclick="switchView('payments')" id="nav_payments" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.creditCard} <span class="sidebar-label">Payments Ledger</span>
            </button>
            <button onclick="switchView('bank-accounts')" id="nav_bank-accounts" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.building} <span class="sidebar-label">Bank Accounts</span>
            </button>
            <button onclick="switchView('access-matrix')" id="nav_access-matrix" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.layers} <span class="sidebar-label">Access Matrix</span>
            </button>
            <button onclick="switchView('audit')" id="nav_audit" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.fileText} <span class="sidebar-label">Audit Logs</span>
            </button>
            <button onclick="switchView('students')" id="nav_students" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between text-stone-300 hover:bg-white/5 transition">
              <span class="flex items-center gap-2.5">${icons.users} <span class="sidebar-label">Students (Proposed)</span></span>
              <span class="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-mono sidebar-label">PLAN</span>
            </button>
            <button onclick="switchView('health')" id="nav_health" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.activity} <span class="sidebar-label">System Health</span>
            </button>
            <button onclick="switchView('auth')" id="nav_auth" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.shieldCheck} <span class="sidebar-label">Device Auth</span>
            </button>
          </nav>
        </div>

        <!-- GROUP 5: SYSTEM & ABOUT -->
        <div>
          <div class="text-[10px] font-bold text-stone-500 uppercase tracking-wider px-2 mb-1.5 sidebar-label">System & About</div>
          <nav class="space-y-0.5">
            <button onclick="switchView('hardware')" id="nav_hardware" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.cpu} <span class="sidebar-label">Hardware Monitor</span>
            </button>
            <button onclick="switchView('settings')" id="nav_settings" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.settings} <span class="sidebar-label">Settings</span>
            </button>
            <button onclick="switchView('about')" id="nav_about" class="nav-btn w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2.5 text-stone-300 hover:bg-white/5 transition">
              ${icons.info} <span class="sidebar-label">About Control Center</span>
            </button>
          </nav>
        </div>

      </div>

      <!-- Sidebar Footer (Collapse Toggle & Version) -->
      <div class="p-3 border-t border-white/10 space-y-2">
        <div class="flex items-center justify-between text-xs text-stone-400">
          <button onclick="toggleSidebar()" class="flex items-center gap-1.5 hover:text-stone-200 transition text-[11px]" title="Toggle Sidebar">
            ${icons.chevronLeft} <span class="sidebar-label">Collapse Sidebar</span>
          </button>
          <span class="text-[10px] font-mono text-stone-500 sidebar-label">v1.2.3</span>
        </div>
      </div>
    </aside>

    <!-- Main Content Canvas -->
    <main class="flex-1 flex flex-col bg-[#09090d] dark:bg-[#09090d] light:bg-[#f9f8f6] overflow-hidden relative">

      <!-- View Header / Breadcrumbs Bar -->
      <div class="h-12 border-b border-white/10 dark:border-white/10 light:border-black/10 px-6 flex items-center justify-between bg-[#0d0d14]/40 flex-shrink-0">
        <div class="flex items-center gap-2 text-xs text-stone-400">
          <span>Control Center</span>
          <span>/</span>
          <span id="currentDomainBreadcrumb" class="text-stone-300">Home & Activity</span>
          <span>/</span>
          <span id="currentViewBreadcrumb" class="text-purple-400 font-medium">Dashboard</span>
        </div>

        <!-- Simulation State Quick Actions -->
        <div class="flex items-center gap-2 text-xs">
          <span class="text-[10px] text-stone-500 font-mono">SIMULATION:</span>
          <button onclick="simulatePermissionDenied()" class="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[11px] transition">Denied View</button>
          <button onclick="simulateOffline()" class="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[11px] transition">Offline</button>
          <button onclick="simulateRevocation()" class="px-2 py-0.5 rounded bg-rose-950/60 hover:bg-rose-900 text-rose-300 text-[11px] border border-rose-500/20 transition">Revoked</button>
        </div>
      </div>

      <!-- Scrollable View Host Container -->
      <div id="viewContainer" class="flex-1 overflow-y-auto p-6">
        <!-- Rendered dynamically -->
      </div>
    </main>

  </div>

  <!-- ========================================================================= -->
  <!-- 3. MODALS & OVERLAYS CONTAINER                                            -->
  <!-- ========================================================================= -->

  <!-- Quick Nav (Command Palette) Modal -->
  <div id="quickNavModal" class="hidden fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-start justify-center pt-20 p-4">
    <div class="bg-stone-900 border border-purple-500/40 rounded-2xl max-w-lg w-full p-4 space-y-3 shadow-2xl">
      <div class="flex items-center gap-2 px-3 py-2 bg-stone-950 rounded-xl border border-white/10">
        ${icons.search}
        <input type="text" id="quickNavInput" oninput="filterQuickNav(this.value)" placeholder="Type a view name (e.g. Subtitle, Payments, Access Matrix)..." class="bg-transparent border-none text-stone-100 text-xs w-full focus:outline-none" autofocus />
        <kbd class="text-[10px] font-mono text-stone-500">ESC</kbd>
      </div>
      <div id="quickNavResults" class="max-h-64 overflow-y-auto space-y-1 text-xs">
        <!-- populated dynamically -->
      </div>
    </div>
  </div>

  <!-- Video Details Modal -->
  <div id="videoDetailsModal" class="hidden fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
    <div class="bg-stone-900 border border-white/10 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
      <div class="flex items-start justify-between border-b border-white/10 pb-3">
        <div>
          <span class="text-[10px] font-mono text-purple-400 font-bold uppercase">Bunny Stream Video Metadata</span>
          <h3 id="videoModalTitle" class="text-sm font-bold text-stone-100 mt-1">Video Asset Details</h3>
        </div>
        <button onclick="closeModal('videoDetailsModal')" class="text-stone-400 hover:text-white">${icons.x}</button>
      </div>
      <div id="videoModalBody" class="space-y-2 text-xs font-mono text-stone-300">
        <!-- populated dynamically -->
      </div>
      <div class="pt-2 flex justify-end">
        <button onclick="closeModal('videoDetailsModal')" class="px-3.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 transition">Close Inspector</button>
      </div>
    </div>
  </div>

  <!-- Upload Modal -->
  <div id="uploadModal" class="hidden fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
    <div class="bg-stone-900 border border-white/10 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
      <div class="flex items-start justify-between border-b border-white/10 pb-3">
        <h3 class="text-sm font-bold text-stone-100">Upload Video to Bunny Stream</h3>
        <button onclick="closeModal('uploadModal')" class="text-stone-400 hover:text-white">${icons.x}</button>
      </div>
      <div class="border-2 border-dashed border-white/10 rounded-xl p-6 text-center space-y-2 hover:border-purple-500/40 transition cursor-pointer" onclick="alert('Simulation: Local file picker triggered')">
        <div class="w-10 h-10 rounded-full bg-purple-500/10 text-purple-400 flex items-center justify-center mx-auto">${icons.uploadCloud}</div>
        <div class="text-xs text-stone-300 font-medium">Select .mp4, .mov or .mkv lecture video</div>
        <div class="text-[10px] text-stone-500">TUS 1.0.0 Resumable Protocol • Direct Chunking</div>
      </div>
      <div class="pt-2 flex justify-end gap-2">
        <button onclick="closeModal('uploadModal')" class="px-3 py-1.5 rounded-lg bg-stone-800 text-xs text-stone-300">Cancel</button>
        <button onclick="alert('Simulation: Upload started in background'); closeModal('uploadModal');" class="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium">Start Upload</button>
      </div>
    </div>
  </div>

  <!-- Locked Welcome Screen Overlay (Triggered by Revocation/Expiry) -->
  <div id="lockedOverlay" class="hidden">
    ${views3.renderLockedWelcome()}
  </div>

  <!-- ========================================================================= -->
  <!-- 4. CORE CONTROLLER JAVASCRIPT                                             -->
  <!-- ========================================================================= -->
  <script>
    // State Store
    const state = {
      activeView: 'overview',
      theme: 'dark',
      sidebarCollapsed: false,
      isOnline: true,
      windowSize: 1440
    };
    window.state = state;

    // View Registries
    const views = {
      overview: { title: 'Dashboard & Operational Overview', domain: 'Home & Activity', render: () => ${JSON.stringify(views1.renderOverview())} },
      activity: { title: 'Local Workstation Activity Log', domain: 'Home & Activity', render: () => ${JSON.stringify(views1.renderActivity())} },
      curriculum: { title: 'Curriculum & Course Catalog', domain: 'Content & Video', render: () => ${JSON.stringify(views1.renderCurriculum())} },
      videos: { title: 'Media Library — Bunny Stream CDN', domain: 'Content & Video', render: () => ${JSON.stringify(views1.renderVideos())} },
      workspace: { title: 'Course Workspace & Asset Explorer', domain: 'Content & Video', render: () => ${JSON.stringify(views1.renderWorkspace())} },
      importer: { title: 'Smart Course Importer (TUS Resilient Pipeline)', domain: 'Content & Video', render: () => ${JSON.stringify(views1.renderImporter())} },
      studio: { title: 'AI Subtitle Studio (Faster-Whisper on RTX 5080)', domain: 'Local AI Studio', render: () => ${JSON.stringify(views1.renderStudio())} },
      queue: { title: 'Subtitle Batch Queue', domain: 'Local AI Studio', render: () => ${JSON.stringify(views2.renderQueue())} },
      models: { title: 'AI Model Manager', domain: 'Local AI Studio', render: () => ${JSON.stringify(views2.renderModels())} },
      history: { title: 'Transcription History Ledger', domain: 'Local AI Studio', render: () => ${JSON.stringify(views2.renderHistory())} },
      support: { title: 'Staff Support Desk (Read-Only Foundation)', domain: 'Platform Operations', render: () => ${JSON.stringify(views2.renderSupport())} },
      payments: { title: 'Payments & Financial Ledger (Read-Only Foundation)', domain: 'Platform Operations', render: () => ${JSON.stringify(views2.renderPayments())} },
      'bank-accounts': { title: 'Approved Deposit Bank Accounts', domain: 'Platform Operations', render: () => ${JSON.stringify(views2.renderBankAccounts())} },
      'access-matrix': { title: 'Staff Access Matrix & Remote Devices', domain: 'Platform Operations', render: () => ${JSON.stringify(views2.renderAccessMatrix())} },
      audit: { title: 'Security Audit Log Explorer (Sensitive Redaction)', domain: 'Platform Operations', render: () => ${JSON.stringify(views3.renderAudit())} },
      students: { title: 'Student Directory & Enrollment Inspector (Proposal)', domain: 'Platform Operations', render: () => ${JSON.stringify(views3.renderStudents())} },
      health: { title: 'System Health & Telemetry Bridge', domain: 'Platform Operations', render: () => ${JSON.stringify(views3.renderHealth())} },
      auth: { title: 'Staff Authentication & Device Enrollment', domain: 'Platform Operations', render: () => ${JSON.stringify(views3.renderAuth())} },
      hardware: { title: 'Hardware Acceleration & NVIDIA RTX 5080 Monitor', domain: 'System & About', render: () => ${JSON.stringify(views3.renderHardware())} },
      settings: { title: 'Workstation Configuration & Settings', domain: 'System & About', render: () => ${JSON.stringify(views3.renderSettings())} },
      about: { title: 'About Edclipse Desktop Control Center', domain: 'System & About', render: () => ${JSON.stringify(views3.renderAbout())} }
    };

    function switchView(viewId) {
      if (!views[viewId]) return;
      state.activeView = viewId;
      const v = views[viewId];

      // Update titles
      document.getElementById('activeViewTitle').textContent = v.title;
      document.getElementById('currentDomainBreadcrumb').textContent = v.domain;
      document.getElementById('currentViewBreadcrumb').textContent = v.title;

      // Update navigation highlight
      document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('bg-purple-900/40', 'text-purple-300', 'font-semibold', 'border', 'border-purple-500/30');
      });
      const activeBtn = document.getElementById('nav_' + viewId);
      if (activeBtn) {
        activeBtn.classList.add('bg-purple-900/40', 'text-purple-300', 'font-semibold', 'border', 'border-purple-500/30');
      }

      // Render content
      document.getElementById('viewContainer').innerHTML = v.render();
    }

    function toggleTheme() {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      if (state.theme === 'light') {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
        document.body.classList.remove('bg-[#09090d]', 'text-stone-100');
        document.body.classList.add('bg-[#f9f8f6]', 'text-stone-900');
      } else {
        document.documentElement.classList.remove('light');
        document.documentElement.classList.add('dark');
        document.body.classList.remove('bg-[#f9f8f6]', 'text-stone-900');
        document.body.classList.add('bg-[#09090d]', 'text-stone-100');
      }
    }

    function toggleSidebar() {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      const sidebar = document.getElementById('desktopSidebar');
      const labels = document.querySelectorAll('.sidebar-label');
      if (state.sidebarCollapsed) {
        sidebar.classList.remove('w-60');
        sidebar.classList.add('w-16');
        labels.forEach(l => l.classList.add('hidden'));
      } else {
        sidebar.classList.remove('w-16');
        sidebar.classList.add('w-60');
        labels.forEach(l => l.classList.remove('hidden'));
      }
    }

    function openModal(id) {
      document.getElementById(id).classList.remove('hidden');
      if (id === 'quickNavModal') {
        populateQuickNav('');
        document.getElementById('quickNavInput').focus();
      }
    }

    function closeModal(id) {
      document.getElementById(id).classList.add('hidden');
    }

    function populateQuickNav(query) {
      const resultsContainer = document.getElementById('quickNavResults');
      const q = (query || '').toLowerCase();
      const matches = Object.keys(views).filter(function(k) {
        return k.includes(q) || views[k].title.toLowerCase().includes(q) || views[k].domain.toLowerCase().includes(q);
      });

      resultsContainer.innerHTML = matches.map(function(k) {
        return '<div onclick="switchView(\\'' + k + '\\'); closeModal(\\'quickNavModal\\');" class="p-2.5 rounded-lg hover:bg-stone-800/80 cursor-pointer flex items-center justify-between text-stone-200">' +
          '<div>' +
            '<div class="font-medium text-stone-100">' + views[k].title + '</div>' +
            '<div class="text-[10px] text-stone-400 font-mono">' + views[k].domain + '</div>' +
          '</div>' +
          '<span class="text-[10px] text-purple-400 font-mono">Jump →</span>' +
        '</div>';
      }).join('');
    }

    function filterQuickNav(val) {
      populateQuickNav(val);
    }

    const videoCatalog = ${JSON.stringify(mockData.videos)};
    function openVideoDetails(guid) {
      const v = videoCatalog.find(function(x) { return x.guid === guid; }) || videoCatalog[0];
      document.getElementById('videoModalTitle').textContent = v.title;
      document.getElementById('videoModalBody').innerHTML =
        '<div class="flex justify-between py-1 border-b border-white/5">' +
          '<span class="text-stone-400">Bunny Stream GUID:</span>' +
          '<span class="text-purple-300 font-mono">' + v.guid + '</span>' +
        '</div>' +
        '<div class="flex justify-between py-1 border-b border-white/5">' +
          '<span class="text-stone-400">Resolution & Status:</span>' +
          '<span class="text-emerald-400 font-mono">' + v.resolution + ' • ' + v.status + '</span>' +
        '</div>' +
        '<div class="flex justify-between py-1 border-b border-white/5">' +
          '<span class="text-stone-400">Duration & Size:</span>' +
          '<span class="text-stone-200 font-mono">' + Math.floor(v.durationSeconds / 60) + 'm ' + (v.durationSeconds % 60) + 's • ' + v.sizeMb + ' MB</span>' +
        '</div>' +
        '<div class="flex justify-between py-1 border-b border-white/5">' +
          '<span class="text-stone-400">Forensic Watermarking:</span>' +
          '<span class="text-purple-400 font-mono font-semibold">DYNAMIC CANVAS HMAC-SHA256</span>' +
        '</div>';
      openModal('videoDetailsModal');
    }

    function launchWebAdminBridge(targetRoute) {
      alert('SSO Web Bridge: Authenticated handoff ticket generated for /admin/' + targetRoute + ' (Delegates privileged mutations to Web Admin).');
    }

    function simulatePermissionDenied() {
      document.getElementById('viewContainer').innerHTML = ${JSON.stringify(views3.renderPermissionDenied())};
    }

    function simulateOffline() {
      state.isOnline = !state.isOnline;
      const beacon = document.getElementById('connectionBeacon');
      const text = document.getElementById('connectionText');
      if (!state.isOnline) {
        beacon.className = 'flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-stone-800 text-stone-400 border border-white/10';
        beacon.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-stone-500"></span> <span>OFFLINE (LOCAL WORKSPACE SAFE)</span>';
      } else {
        beacon.className = 'flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
        beacon.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span> <span>ONLINE (WATCHDOG 60s)</span>';
      }
    }

    function simulateRevocation() {
      document.getElementById('lockedOverlay').classList.remove('hidden');
    }

    function simulateExpiredSession() {
      document.getElementById('lockedOverlay').classList.remove('hidden');
    }

    function dismissLockScreen() {
      document.getElementById('lockedOverlay').classList.add('hidden');
      alert('Simulation: Re-authenticating via OAuth 2.0 PKCE browser loopback...');
    }

    function switchWindowPreset(width) {
      state.windowSize = parseInt(width);
      console.log('Window preset switched to:', width);
    }

    // Keyboard shortcuts
    window.addEventListener('keydown', function(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openModal('quickNavModal');
      }
      if (e.key === 'Escape') {
        closeModal('quickNavModal');
        closeModal('videoDetailsModal');
        closeModal('uploadModal');
      }
    });

    window.state = state;
    window.views = views;
    window.switchView = switchView;
    window.toggleTheme = toggleTheme;
    window.toggleSidebar = toggleSidebar;
    window.openModal = openModal;
    window.closeModal = closeModal;
    window.openVideoDetails = openVideoDetails;
    window.simulatePermissionDenied = simulatePermissionDenied;
    window.simulateOffline = simulateOffline;
    window.simulateRevocation = simulateRevocation;
    window.simulateExpiredSession = simulateExpiredSession;

    // Initialize default view
    switchView('overview');
  </script>
</body>
</html>
`;

fs.writeFileSync(path.join(__dirname, '../prototypes/phase-2-8-batch-6/index.html'), htmlContent);
console.log('Prototype generated successfully at prototypes/phase-2-8-batch-6/index.html');
