// Mock data for Edclipse Desktop Control Center Prototype Studio
module.exports = {
  hardware: {
    os: "Windows 11 Pro 64-bit (Build 26100.2033)",
    python_version: "3.12.6",
    ctranslate2_version: "4.8.3",
    cpu_model: "AMD Ryzen 9 7950X 16-Core Processor",
    cpu_logical_cores: 32,
    supported_cpu_types: ["float32", "int8", "int8_float16"],
    gpu_detected: true,
    gpu_name: "NVIDIA GeForce RTX 5080",
    gpu_vram_total_mb: 16384,
    gpu_vram_free_mb: 12450,
    gpu_driver_version: "560.81",
    gpu_cuda_version: "12.4",
    supported_cuda_types: ["float16", "int8_float16", "bfloat16"],
    gpu_compatible: true,
    gpu_verified: true
  },
  session: {
    user: {
      id: "usr_founder_01",
      email: "founder@edclipse.internal",
      displayName: "Omar M. (Founder)",
      role: "SUPER_ADMIN",
      department: "Platform Executive",
      avatarUrl: null
    },
    device: {
      deviceId: "dev_rtx5080_workstation_01",
      deviceName: "OMAR-RTX5080-STATION",
      platform: "windows",
      registeredAt: "2026-10-18T10:15:00Z",
      lastHeartbeat: "Just now",
      ipAddress: "192.168.1.*** (Local LAN)",
      appVersion: "1.2.3-native",
      isTrusted: true
    },
    capabilities: [
      "content.curriculum.view",
      "content.curriculum.sections.create",
      "content.curriculum.video.browse",
      "content.curriculum.video.upload",
      "content.curriculum.video.delete_file",
      "staff.roster.view",
      "commerce.payments.view",
      "commerce.matrix.view",
      "support.ticket.view",
      "security.audit.view",
      "system.health.view",
      "users.directory.view"
    ],
    isSimulated: false,
    sessionExpiresIn: "14m 42s"
  },
  models: [
    { name: "tiny", size_mb: 75, actual_size_mb: 74.6, vram_req_mb: 500, speed: "10x", description: "Ultra-fast preview, lowest resource footprint", is_installed: true },
    { name: "base", size_mb: 145, actual_size_mb: 141.0, vram_req_mb: 1000, speed: "7x", description: "Fast balanced model for quick drafts", is_installed: true },
    { name: "small", size_mb: 485, actual_size_mb: 463.7, vram_req_mb: 2000, speed: "4x", description: "Recommended daily driver for lecture transcripts", is_installed: true },
    { name: "medium", size_mb: 1530, actual_size_mb: 1460.2, vram_req_mb: 5000, speed: "2x", description: "High-precision model with advanced technical vocabulary", is_installed: false },
    { name: "large-v3", size_mb: 3100, actual_size_mb: 2980.5, vram_req_mb: 8000, speed: "1x", description: "State-of-the-art multilingual accuracy & timing alignment", is_installed: false }
  ],
  subtitleQueue: [
    {
      id: "job_sub_101",
      courseTitle: "Mastering Next.js 15 & High-Scale Systems",
      sectionTitle: "Section 4: Edge Runtime Architecture",
      lectureTitle: "Lecture 14: Streaming SSR and Forensic Anti-Piracy Watermarking",
      videoDuration: 1145,
      stage: "TRANSCRIBING",
      progressPct: 68,
      elapsedSeconds: 24,
      model: "small",
      device: "cuda",
      language: "en",
      latestSnippet: "and here we dynamically inject the forensic canvas overlay using HMAC SHA-256 tokens directly into the video pipeline..."
    },
    {
      id: "job_sub_102",
      courseTitle: "PostgreSQL 16 High-Concurrency Internals",
      sectionTitle: "Section 2: Locking Mechanics",
      lectureTitle: "Lecture 08: Pessimistic Row Locking with SELECT FOR UPDATE",
      videoDuration: 890,
      stage: "QUEUED",
      progressPct: 0,
      elapsedSeconds: 0,
      model: "small",
      device: "cuda",
      language: "en",
      latestSnippet: "Pending previous job completion..."
    },
    {
      id: "job_sub_103",
      courseTitle: "Applied Neural Systems on Local Workstations",
      sectionTitle: "Section 1: Hardware Acceleration",
      lectureTitle: "Lecture 03: PyTorch CUDA Kernels & Tensor Core Optimization",
      videoDuration: 1420,
      stage: "REVIEWING",
      progressPct: 100,
      elapsedSeconds: 38,
      model: "small",
      device: "cuda",
      language: "en",
      latestSnippet: "Inference completed. 184 cues generated with 99.4% confidence score."
    },
    {
      id: "job_sub_104",
      courseTitle: "Sovereign Design Systems & High-Density UI",
      sectionTitle: "Section 3: Palette Calibration",
      lectureTitle: "Lecture 09: WCAG 2.1 AA Contrast Ratios in Dark Interfaces",
      videoDuration: 620,
      stage: "COMPLETED",
      progressPct: 100,
      elapsedSeconds: 16,
      model: "small",
      device: "cuda",
      language: "en",
      latestSnippet: "Exported to WebVTT and synced to Bunny Stream Library 763761."
    }
  ],
  courses: [
    {
      id: "crs_nextjs_scale",
      slug: "mastering-nextjs-15-high-scale-systems",
      title: "Mastering Next.js 15 & High-Scale Systems",
      status: "PUBLISHED",
      sectionsCount: 8,
      lecturesCount: 42,
      durationMinutes: 480,
      tier: "Core",
      localFolder: "E:\\EdclipseWorkspace\\Courses\\nextjs-15-scale",
      syncStatus: "IN_SYNC"
    },
    {
      id: "crs_postgres_locks",
      slug: "postgresql-16-high-concurrency-internals",
      title: "PostgreSQL 16 High-Concurrency Internals",
      status: "PUBLISHED",
      sectionsCount: 6,
      lecturesCount: 30,
      durationMinutes: 340,
      tier: "Plus",
      localFolder: "E:\\EdclipseWorkspace\\Courses\\postgres-16-internals",
      syncStatus: "IN_SYNC"
    },
    {
      id: "crs_neural_workstations",
      slug: "applied-neural-systems-local-workstations",
      title: "Applied Neural Systems on Local Workstations",
      status: "PUBLISHED",
      sectionsCount: 10,
      lecturesCount: 54,
      durationMinutes: 620,
      tier: "Elite",
      localFolder: "E:\\EdclipseWorkspace\\Courses\\neural-workstations",
      syncStatus: "MODIFIED_LOCALLY"
    },
    {
      id: "crs_sovereign_ui",
      slug: "sovereign-design-systems-high-density-ui",
      title: "Sovereign Design Systems & High-Density UI",
      status: "PUBLISHED",
      sectionsCount: 5,
      lecturesCount: 28,
      durationMinutes: 290,
      tier: "Starter",
      localFolder: "E:\\EdclipseWorkspace\\Courses\\sovereign-ui",
      syncStatus: "IN_SYNC"
    }
  ],
  videos: [
    {
      guid: "bny_vid_84920192",
      title: "Edge Runtime Architecture & Streaming SSR.mp4",
      durationSeconds: 1145,
      resolution: "1080p",
      sizeMb: 428.5,
      status: "READY",
      subtitlesCount: 2,
      updatedAt: "2026-10-21 14:32"
    },
    {
      guid: "bny_vid_73910284",
      title: "Pessimistic Row Locking with SELECT FOR UPDATE.mp4",
      durationSeconds: 890,
      resolution: "1080p",
      sizeMb: 312.0,
      status: "READY",
      subtitlesCount: 1,
      updatedAt: "2026-10-20 18:05"
    },
    {
      guid: "bny_vid_62849102",
      title: "PyTorch CUDA Kernels & Tensor Core Optimization.mp4",
      durationSeconds: 1420,
      resolution: "4K UHD",
      sizeMb: 940.2,
      status: "ENCODING",
      subtitlesCount: 0,
      updatedAt: "2026-10-22 09:12"
    },
    {
      guid: "bny_vid_51928374",
      title: "WCAG 2.1 AA Contrast Ratios in Dark Interfaces.mp4",
      durationSeconds: 620,
      resolution: "1080p",
      sizeMb: 215.8,
      status: "READY",
      subtitlesCount: 3,
      updatedAt: "2026-10-19 11:40"
    }
  ],
  supportTickets: [
    {
      id: "tkt_sup_9481",
      studentName: "Hamza A. (PK)",
      subject: "Bank wire payment receipt verification delay",
      category: "BILLING",
      priority: "HIGH",
      status: "IN_PROGRESS",
      slaTimeRemaining: "42m",
      assignedAgent: "Sarah K. (Support)",
      lastActivity: "8m ago"
    },
    {
      id: "tkt_sup_9482",
      studentName: "Rahul S. (IN)",
      subject: "Course progress synchronization on mobile browser",
      category: "TECHNICAL",
      priority: "NORMAL",
      status: "OPEN",
      slaTimeRemaining: "2h 15m",
      assignedAgent: "Unassigned",
      lastActivity: "22m ago"
    },
    {
      id: "tkt_sup_9483",
      studentName: "Elena V. (GLOBAL)",
      subject: "TOTP authenticator app device replacement assistance",
      category: "SECURITY",
      priority: "CRITICAL",
      status: "OPEN",
      slaTimeRemaining: "18m",
      assignedAgent: "Security Desk",
      lastActivity: "4m ago"
    }
  ],
  payments: [
    {
      id: "ord_pay_90214",
      amountFormatted: "PKR 14,500",
      method: "MANUAL_BANK_WIRE",
      studentMasked: "z***@gmail.com",
      status: "PENDING_VERIFICATION",
      date: "2026-10-22 10:14",
      proofAttached: true
    },
    {
      id: "ord_pay_90213",
      amountFormatted: "INR 3,999",
      method: "SAFEPAY",
      studentMasked: "r***@rediffmail.com",
      status: "COMPLETED",
      date: "2026-10-22 09:48",
      proofAttached: false
    },
    {
      id: "ord_pay_90212",
      amountFormatted: "USD $49.00",
      method: "NOWPAYMENTS_CRYPTO",
      studentMasked: "d***@proton.me",
      status: "COMPLETED",
      date: "2026-10-22 08:30",
      proofAttached: false
    },
    {
      id: "ord_pay_90211",
      amountFormatted: "PKR 7,500",
      method: "MANUAL_BANK_WIRE",
      studentMasked: "k***@yahoo.com",
      status: "VOIDED",
      date: "2026-10-21 16:20",
      proofAttached: true
    }
  ],
  bankAccounts: [
    {
      bankName: "Meezan Bank Limited",
      accountTitle: "Edclipse Education Systems SMC-Pvt Ltd",
      accountNumber: "0219-0105829102",
      iban: "PK42MEZN0002190105829102",
      currency: "PKR",
      status: "ACTIVE_PRIMARY"
    },
    {
      bankName: "HDFC Bank India",
      accountTitle: "Edclipse Tech India Private Limited",
      accountNumber: "50200084918204",
      ifsc: "HDFC0001824",
      currency: "INR",
      status: "ACTIVE_PRIMARY"
    },
    {
      bankName: "JPMorgan Chase Bank N.A.",
      accountTitle: "Edclipse Global Holdings LLC",
      accountNumber: "481029481920",
      routingNumber: "021000021",
      currency: "USD",
      status: "ACTIVE_PRIMARY"
    }
  ],
  accessMatrixStaff: [
    {
      name: "Omar M. (Founder)",
      emailMasked: "f***@edclipse.internal",
      role: "SUPER_ADMIN",
      devicesCount: 2,
      standing: "ACTIVE",
      temporaryGrants: 0
    },
    {
      name: "Sarah K.",
      emailMasked: "s***@edclipse.internal",
      role: "SUPPORT_LEAD",
      devicesCount: 1,
      standing: "ACTIVE",
      temporaryGrants: 1
    },
    {
      name: "Tariq B.",
      emailMasked: "t***@edclipse.internal",
      role: "CONTENT_CREATOR",
      devicesCount: 1,
      standing: "ACTIVE",
      temporaryGrants: 0
    },
    {
      name: "Zainab R.",
      emailMasked: "z***@edclipse.internal",
      role: "FINANCE_OPERATOR",
      devicesCount: 1,
      standing: "ACTIVE",
      temporaryGrants: 0
    }
  ],
  auditLogs: [
    {
      id: "aud_evt_701",
      action: "BANK_WIRE_VERIFIED",
      actorMasked: "Omar M. (Founder)",
      target: "Payment: ord_pay_90209",
      timestamp: "2026-10-22 11:20:14",
      severity: "INFO",
      redactedDiff: "Amount: PKR 14,500. Status: PENDING -> COMPLETED."
    },
    {
      id: "aud_evt_702",
      action: "DESKTOP_DEVICE_ENROLLED",
      actorMasked: "Sarah K.",
      target: "Device: SARAH-THINKPAD-X1",
      timestamp: "2026-10-22 10:45:00",
      severity: "INFO",
      redactedDiff: "IP: 182.185.***.***. Device JWT issued with 15m TTL."
    },
    {
      id: "aud_evt_703",
      action: "MFA_METHOD_STEP_UP",
      actorMasked: "Elena V.",
      target: "User: usr_std_9182",
      timestamp: "2026-10-22 09:12:30",
      severity: "WARNING",
      redactedDiff: "TOTP challenge passed. [SECRET REDACTED]."
    }
  ],
  studentsProposed: [
    {
      id: "std_49102",
      name: "Bilal Tariq",
      emailMasked: "b***@gmail.com",
      residency: "PK",
      currency: "PKR",
      tier: "Plus",
      allowanceRemaining: "3 / 5 credits",
      walletBalance: "PKR 2,450",
      standing: "ACTIVE",
      enrolledCoursesCount: 4
    },
    {
      id: "std_49103",
      name: "Ananya Sharma",
      emailMasked: "a***@outlook.com",
      residency: "IN",
      currency: "INR",
      tier: "Core",
      allowanceRemaining: "1 / 2 credits",
      walletBalance: "INR 450",
      standing: "ACTIVE",
      enrolledCoursesCount: 2
    },
    {
      id: "std_49104",
      name: "Marcus Vance",
      emailMasked: "m***@icloud.com",
      residency: "GLOBAL",
      currency: "USD",
      tier: "Unlimited",
      allowanceRemaining: "Unlimited",
      walletBalance: "USD $0.00",
      standing: "ACTIVE",
      enrolledCoursesCount: 11
    },
    {
      id: "std_49105",
      name: "Usman Ghani",
      emailMasked: "u***@gmail.com",
      residency: "PK",
      currency: "PKR",
      tier: "None (Free)",
      allowanceRemaining: "0 credits",
      walletBalance: "PKR 0",
      standing: "PENDING_APPROVAL",
      enrolledCoursesCount: 0
    }
  ]
};
