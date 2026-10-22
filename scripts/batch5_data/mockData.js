// Authoritative Mock Data matching genuine Edclipse backend Prisma schemas & API models
module.exports = {
  kpis: {
    activeStudents: "14,820",
    activeStudentsGrowth: "+12.4%",
    monthlyRevenuePKR: "₨ 4,820,500",
    monthlyRevenueUSD: "$17,216.07",
    revenueGrowth: "+18.9%",
    videoHoursStreamed: "184,290 hrs",
    bandwidthGB: "42.8 TB",
    pendingWireTransfers: 3,
    openSupportTickets: 7,
    trialAbuseAlerts: 2,
    dbLatency: "2.4 ms",
    bunnyStatus: "OPTIMAL (99.98%)"
  },

  courses: [
    {
      id: "crs_next15_fullstack",
      title: "Enterprise Next.js 15 & Server Actions Architecture",
      slug: "enterprise-nextjs-15-server-actions",
      status: "PUBLISHED",
      tier: "Core & Above",
      pricePKR: 12500,
      priceINR: 3750,
      priceUSD: 45,
      enrollments: 4210,
      completionRate: "78.4%",
      bunnyCollectionId: "col_763761_next15",
      totalLectures: 48,
      durationHrs: "22.5 hrs"
    },
    {
      id: "crs_sovereign_ui",
      title: "Sovereign UI: Advanced Design Systems & Micro-Interactions",
      slug: "sovereign-ui-design-systems",
      status: "PUBLISHED",
      tier: "Plus & Above",
      pricePKR: 16000,
      priceINR: 4800,
      priceUSD: 58,
      enrollments: 2840,
      completionRate: "84.1%",
      bunnyCollectionId: "col_763761_ui",
      totalLectures: 36,
      durationHrs: "18.0 hrs"
    },
    {
      id: "crs_python_ai_agents",
      title: "Agentic AI Engineering: Autonomous Systems & Tool Use",
      slug: "agentic-ai-engineering-systems",
      status: "PUBLISHED",
      tier: "Elite & Above",
      pricePKR: 24000,
      priceINR: 7200,
      priceUSD: 85,
      enrollments: 1980,
      completionRate: "69.2%",
      bunnyCollectionId: "col_763761_ai",
      totalLectures: 52,
      durationHrs: "28.4 hrs"
    },
    {
      id: "crs_postgres_perf",
      title: "PostgreSQL 16 High-Throughput & Row-Level Locking",
      slug: "postgresql-16-high-throughput",
      status: "PUBLISHED",
      tier: "Core & Above",
      pricePKR: 11000,
      priceINR: 3300,
      priceUSD: 39,
      enrollments: 3420,
      completionRate: "81.0%",
      bunnyCollectionId: "col_763761_pg",
      totalLectures: 30,
      durationHrs: "14.2 hrs"
    },
    {
      id: "crs_cloud_security",
      title: "Zero-Trust Cloud Infrastructure & Hardware MFA",
      slug: "zero-trust-cloud-infrastructure",
      status: "DRAFT",
      tier: "Elite & Above",
      pricePKR: 19500,
      priceINR: 5850,
      priceUSD: 70,
      enrollments: 0,
      completionRate: "0.0%",
      bunnyCollectionId: "col_763761_sec",
      totalLectures: 24,
      durationHrs: "12.0 hrs"
    }
  ],

  curriculumSections: [
    {
      id: "sec_1",
      title: "Module 1: Modern Architectural Foundation & Next.js 15 App Router",
      order: 1,
      lectures: [
        { id: "lec_101", title: "1.1 Architectural Invariants & Server/Client Boundary", duration: "18:42", bunnyId: "bun_vid_891230", subtitles: 2, attachments: 1, published: true },
        { id: "lec_102", title: "1.2 React 19 Server Actions with Optimistic UI", duration: "24:15", bunnyId: "bun_vid_891231", subtitles: 2, attachments: 2, published: true },
        { id: "lec_103", title: "1.3 Row-Level Locking in PostgreSQL 16 & Prisma", duration: "31:05", bunnyId: "bun_vid_891232", subtitles: 1, attachments: 1, published: true }
      ]
    },
    {
      id: "sec_2",
      title: "Module 2: High-Concurreny State & RBAC 4.0 Capability Evaluation",
      order: 2,
      lectures: [
        { id: "lec_201", title: "2.1 Effective Capability Calculation & Branch Ceilings", duration: "22:18", bunnyId: "bun_vid_891240", subtitles: 2, attachments: 1, published: true },
        { id: "lec_202", title: "2.2 Break-Glass Emergency Escalation & Dual-Log Audit", duration: "27:50", bunnyId: "bun_vid_891241", subtitles: 2, attachments: 3, published: true }
      ]
    }
  ],

  payments: [
    {
      id: "ord_wire_pk_99182",
      orderNumber: "EDC-2026-99182",
      userEmail: "hassan.raza@gmail.com",
      userName: "Hassan Raza",
      rail: "MANUAL_BANK_WIRE",
      amountFormatted: "₨ 8,500",
      amountMinor: 850000,
      currency: "PKR",
      purpose: "MEMBERSHIP: Plus (30-Day)",
      status: "UNDER_REVIEW",
      createdAt: "2026-10-22 08:34:12",
      reference: "MEZN-PK-9812401",
      bankName: "Meezan Bank Ltd",
      receiptUrl: "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=800&q=80",
      notes: "Student uploaded Meezan app wire screenshot. Awaiting staff verification."
    },
    {
      id: "ord_wire_pk_99180",
      orderNumber: "EDC-2026-99180",
      userEmail: "bilal.ahmed@hotmail.com",
      userName: "Bilal Ahmed",
      rail: "MANUAL_BANK_WIRE",
      amountFormatted: "₨ 14,000",
      amountMinor: 1400000,
      currency: "PKR",
      purpose: "MEMBERSHIP: Elite (30-Day)",
      status: "UNDER_REVIEW",
      createdAt: "2026-10-22 07:15:40",
      reference: "HBL-TXN-773619",
      bankName: "Habib Bank Limited",
      receiptUrl: "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=800&q=80",
      notes: "Wire transfer reference matched HBL online banking receipt."
    },
    {
      id: "ord_card_in_99175",
      orderNumber: "EDC-2026-99175",
      userEmail: "priya.sharma@gmail.com",
      userName: "Priya Sharma",
      rail: "SAFEPAY",
      amountFormatted: "₹ 4,800",
      amountMinor: 480000,
      currency: "INR",
      purpose: "COURSE: Sovereign UI Masterclass",
      status: "COMPLETED",
      createdAt: "2026-10-22 06:40:22",
      reference: "sp_ch_88194204",
      bankName: "Visa / SafePay Direct",
      receiptUrl: null,
      notes: "Card processed instantly via SafePay."
    },
    {
      id: "ord_crypto_gl_99168",
      orderNumber: "EDC-2026-99168",
      userEmail: "marcus.vance@techcorp.io",
      userName: "Marcus Vance",
      rail: "NOWPAYMENTS_CRYPTO",
      amountFormatted: "$85.00",
      amountMinor: 8500,
      currency: "USD",
      purpose: "COURSE: Agentic AI Engineering",
      status: "COMPLETED",
      createdAt: "2026-10-21 23:12:05",
      reference: "np_usdt_trc20_991823",
      bankName: "USDT (TRC-20)",
      receiptUrl: null,
      notes: "12 network confirmations received."
    },
    {
      id: "ord_wallet_pk_99160",
      orderNumber: "EDC-2026-99160",
      userEmail: "amina.khan@edclipse.pk",
      userName: "Amina Khan",
      rail: "INTERNAL_WALLET",
      amountFormatted: "₨ 2,500",
      amountMinor: 250000,
      currency: "PKR",
      purpose: "MEMBERSHIP: Starter (30-Day)",
      status: "COMPLETED",
      createdAt: "2026-10-21 19:45:10",
      reference: "wlt_debit_99160",
      bankName: "Edclipse Student Wallet",
      receiptUrl: null,
      notes: "Instant wallet balance debit."
    }
  ],

  membershipTiers: [
    {
      id: "tier_starter",
      name: "Starter",
      slug: "starter",
      pricePKR: 2500,
      priceINR: 750,
      priceUSD: 12,
      durationDays: 30,
      initialCredits: 1,
      renewalCredits: 1,
      renewalPolicy: "MANUAL_RENEWAL (DEC-026)",
      features: ["1 Course Unlock Token per cycle", "Standard 1080p Video Stream", "Community Q&A Access"],
      activeSubscribers: 5410
    },
    {
      id: "tier_core",
      name: "Core",
      slug: "core",
      pricePKR: 4900,
      priceINR: 1470,
      priceUSD: 24,
      durationDays: 30,
      initialCredits: 2,
      renewalCredits: 2,
      renewalPolicy: "MANUAL_RENEWAL (DEC-026)",
      features: ["2 Course Unlock Tokens per cycle", "Bunny CDN Fast Stream", "Lecture Attachments & ZIP Notes"],
      activeSubscribers: 4120
    },
    {
      id: "tier_plus",
      name: "Plus",
      slug: "plus",
      pricePKR: 8500,
      priceINR: 2550,
      priceUSD: 42,
      durationDays: 30,
      initialCredits: 4,
      renewalCredits: 4,
      renewalPolicy: "MANUAL_RENEWAL (DEC-026)",
      features: ["4 Course Unlock Tokens per cycle", "Priority Support Desk Queue", "Direct Instructor Q&A"],
      activeSubscribers: 2890
    },
    {
      id: "tier_elite",
      name: "Elite",
      slug: "elite",
      pricePKR: 14000,
      priceINR: 4200,
      priceUSD: 69,
      durationDays: 30,
      initialCredits: 8,
      renewalCredits: 8,
      renewalPolicy: "MANUAL_RENEWAL (DEC-026)",
      features: ["8 Course Unlock Tokens per cycle", "Offline Desktop App Access", "Early Access to New Courses"],
      activeSubscribers: 1650
    },
    {
      id: "tier_unlimited",
      name: "Unlimited",
      slug: "unlimited",
      pricePKR: 24000,
      priceINR: 7200,
      priceUSD: 119,
      durationDays: 30,
      initialCredits: 999,
      renewalCredits: 999,
      renewalPolicy: "MANUAL_RENEWAL (DEC-026)",
      features: ["All Published Catalog Courses Included", "1-on-1 Code Review Sessions", "Founder VIP Advisory Channel"],
      activeSubscribers: 750
    }
  ],

  accessMatrixRules: [
    { courseTitle: "Enterprise Next.js 15", starter: "ALLOWANCE (1)", core: "INCLUDED", plus: "INCLUDED", elite: "INCLUDED", unlimited: "INCLUDED", trial: true },
    { courseTitle: "Sovereign UI Masterclass", starter: "PURCHASE ONLY", core: "ALLOWANCE (1)", plus: "INCLUDED", elite: "INCLUDED", unlimited: "INCLUDED", trial: true },
    { courseTitle: "Agentic AI Engineering", starter: "PURCHASE ONLY", core: "PURCHASE ONLY", plus: "ALLOWANCE (2)", elite: "INCLUDED", unlimited: "INCLUDED", trial: false },
    { courseTitle: "PostgreSQL 16 High-Throughput", starter: "ALLOWANCE (1)", core: "INCLUDED", plus: "INCLUDED", elite: "INCLUDED", unlimited: "INCLUDED", trial: true },
    { courseTitle: "Zero-Trust Cloud Infrastructure", starter: "PURCHASE ONLY", core: "PURCHASE ONLY", plus: "PURCHASE ONLY", elite: "INCLUDED", unlimited: "INCLUDED", trial: false }
  ],

  offers: [
    { id: "off_launch_pk", code: "LAUNCH2026", discountPercent: 20, region: "PAKISTAN (PKR)", status: "ACTIVE", usedCount: 842, maxUses: 2000, expiresAt: "2026-11-30" },
    { id: "off_student_in", code: "CAMPUS30", discountPercent: 30, region: "INDIA (INR)", status: "ACTIVE", usedCount: 418, maxUses: 1000, expiresAt: "2026-11-15" },
    { id: "off_global_vip", code: "VIP50GLOBAL", discountPercent: 50, region: "GLOBAL (USD)", status: "SCHEDULED", usedCount: 0, maxUses: 500, expiresAt: "2026-12-31" }
  ],

  rewards: {
    pointsPerReferral: 250,
    pointsPerCourseCompleted: 100,
    pointsPerDailyStreak: 15,
    catalog: [
      { id: "rew_1", title: "1 Course Unlock Token", pointsCost: 1000, totalRedeemed: 320, available: true },
      { id: "rew_2", title: "7-Day Pro Extension Pass", pointsCost: 650, totalRedeemed: 512, available: true },
      { id: "rew_3", title: "Sovereign Amethyst Swag Pack", pointsCost: 3500, totalRedeemed: 45, available: false }
    ],
    pendingQueue: [
      { id: "red_981", student: "Zeeshan Ali (PKR)", reward: "1 Course Unlock Token", points: 1000, date: "2026-10-22 09:12", status: "FULFILLED" },
      { id: "red_982", student: "Meera Patel (INR)", reward: "7-Day Pro Extension Pass", points: 650, date: "2026-10-22 08:04", status: "PENDING_REVIEW" }
    ]
  },

  users: [
    {
      id: "usr_pk_98124",
      name: "Amina Khan",
      email: "amina.khan@edclipse.pk",
      residency: "PAKISTAN",
      currency: "PKR",
      walletBalance: "₨ 4,500",
      status: "ACTIVE",
      tier: "Starter (30-Day)",
      mfaEnabled: true,
      sessionsCount: 2,
      enrollmentsCount: 3,
      createdAt: "2026-09-14",
      lastLogin: "12 mins ago"
    },
    {
      id: "usr_pk_98125",
      name: "Hassan Raza",
      email: "hassan.raza@gmail.com",
      residency: "PAKISTAN",
      currency: "PKR",
      walletBalance: "₨ 0",
      status: "PENDING_REVIEW",
      tier: "Free Tier (Unverified Wire)",
      mfaEnabled: false,
      sessionsCount: 1,
      enrollmentsCount: 0,
      createdAt: "2026-10-22",
      lastLogin: "28 mins ago"
    },
    {
      id: "usr_in_88204",
      name: "Priya Sharma",
      email: "priya.sharma@gmail.com",
      residency: "INDIA",
      currency: "INR",
      walletBalance: "₹ 1,200",
      status: "ACTIVE",
      tier: "Core (30-Day)",
      mfaEnabled: true,
      sessionsCount: 3,
      enrollmentsCount: 5,
      createdAt: "2026-08-02",
      lastLogin: "2 hours ago"
    },
    {
      id: "usr_gl_77190",
      name: "Marcus Vance",
      email: "marcus.vance@techcorp.io",
      residency: "GLOBAL",
      currency: "USD",
      walletBalance: "$120.00",
      status: "ACTIVE",
      tier: "Unlimited (30-Day)",
      mfaEnabled: true,
      sessionsCount: 2,
      enrollmentsCount: 14,
      createdAt: "2026-07-11",
      lastLogin: "5 hours ago"
    },
    {
      id: "usr_pk_98002",
      name: "Kamran Akram",
      email: "kamran.akram@suspicious.net",
      residency: "PAKISTAN",
      currency: "PKR",
      walletBalance: "₨ 0",
      status: "SUSPENDED",
      tier: "Suspended (Trial Abuse)",
      mfaEnabled: false,
      sessionsCount: 0,
      enrollmentsCount: 1,
      createdAt: "2026-10-18",
      lastLogin: "3 days ago"
    }
  ],

  supportTickets: [
    {
      id: "tkt_88192",
      reference: "TIC-88192",
      studentName: "Hassan Raza",
      studentEmail: "hassan.raza@gmail.com",
      subject: "Wire transfer submission receipt verification",
      category: "BILLING",
      priority: "HIGH",
      status: "WAITING_FOR_SUPPORT",
      slaTimeLeft: "01:24:18",
      createdAt: "42 mins ago",
      residency: "PAKISTAN (PKR)",
      walletBalance: "₨ 0",
      activeTier: "Free Tier",
      messages: [
        { sender: "Hassan Raza", isStaff: false, time: "42 mins ago", text: "Hello team, I transferred PKR 8,500 via Meezan app this morning for Plus tier. I uploaded the screenshot. Could you please review and activate my account?" },
        { sender: "System Bot", isStaff: true, time: "41 mins ago", text: "Ticket acknowledged. Assigned to Billing Queue with SLA priority HIGH." }
      ]
    },
    {
      id: "tkt_88190",
      reference: "TIC-88190",
      studentName: "Priya Sharma",
      studentEmail: "priya.sharma@gmail.com",
      subject: "Lecture 1.3 video buffering on Jio Fiber",
      category: "TECHNICAL",
      priority: "MEDIUM",
      status: "STAFF_REPLIED",
      slaTimeLeft: "03:45:00",
      createdAt: "3 hours ago",
      residency: "INDIA (INR)",
      walletBalance: "₹ 1,200",
      activeTier: "Core",
      messages: [
        { sender: "Priya Sharma", isStaff: false, time: "3 hours ago", text: "Video player in lecture 1.3 keeps dropping quality from 1080p to 480p on Jio connection." },
        { sender: "Hamza Ali (Staff)", isStaff: true, time: "2 hours ago", text: "Hi Priya, we purged the regional CDN edge cache for Mumbai POP. Could you refresh your player and confirm if it stabilizes?" }
      ]
    }
  ],

  auditLogs: [
    {
      id: "aud_108249",
      timestamp: "2026-10-22 09:24:18",
      actor: "omar.hameed@edclipse.com (OWNER)",
      action: "MEMBERSHIP_TIER_UPDATE",
      category: "MEMBERSHIP",
      target: "tier_starter",
      ip: "182.180.124.90",
      diff: JSON.stringify({ field: "initialCredits", before: 1, after: 1, policy: "DEC-030 Enforced" }, null, 2)
    },
    {
      id: "aud_108248",
      timestamp: "2026-10-22 08:35:10",
      actor: "ayesha.malik@edclipse.com (FINANCE)",
      action: "WIRE_TRANSFER_REVIEWED",
      category: "BILLING",
      target: "ord_wire_pk_99182",
      ip: "39.40.18.210",
      diff: JSON.stringify({ status: "UNDER_REVIEW", notes: "Receipt checked against Meezan portal" }, null, 2)
    },
    {
      id: "aud_108247",
      timestamp: "2026-10-22 07:12:04",
      actor: "system_security_daemon",
      action: "TRIAL_ABUSE_FLAGGED",
      category: "SECURITY",
      target: "usr_pk_98002",
      ip: "103.255.4.12",
      diff: JSON.stringify({ score: 94, reason: "4 accounts created from identical browser fingerprint in 30 mins" }, null, 2)
    }
  ],

  trialReviews: [
    {
      id: "tr_9910",
      studentName: "Kamran Akram",
      email: "kamran.akram@suspicious.net",
      abuseScore: 94,
      flags: ["IP_CLUSTER", "SAME_DEVICE_UUID", "TEMP_EMAIL_DOMAIN"],
      residency: "PAKISTAN (PKR)",
      devicesDetected: 4,
      courseAttempted: "Sovereign UI Masterclass",
      status: "SUSPENDED"
    },
    {
      id: "tr_9911",
      studentName: "Tariq Mahmood",
      email: "tariq.m@fast.edu.pk",
      abuseScore: 35,
      flags: ["MULTIPLE_LOGIN_SAME_SUBNET"],
      residency: "PAKISTAN (PKR)",
      devicesDetected: 2,
      courseAttempted: "Enterprise Next.js 15",
      status: "PENDING_REVIEW"
    }
  ],

  health: {
    status: "HEALTHY",
    dbPool: { active: 18, idle: 32, max: 50, latency: "2.4 ms", engine: "PostgreSQL 16.3 on Contabo VPS" },
    bunnyStream: { status: "OPERATIONAL", collection: 763761, apiLatency: "48 ms", storageGB: "842 GB" },
    redisCache: { status: "OPERATIONAL", hitRate: "94.2%", memoryUsed: "312 MB" },
    regionalEngine: { status: "ENFORCING", rates: { PKR: 280.0, INR: 83.5, USD: 1.0 } },
    supportPurge: { status: "ACTIVE", retentionWindow: "resolvedAt + 5 hours" }
  },

  settings: {
    rates: { PKR: 280.0, INR: 83.5 },
    supportEmail: "support@edclipse.com",
    contactEmail: "founder@edclipse.com",
    discordUrl: "https://discord.gg/edclipse-learning",
    maintenanceMode: false,
    bunnyWatermarking: true,
    bankDetails: {
      bankName: "Meezan Bank Limited",
      accountTitle: "Edclipse EdTech Pvt Ltd",
      accountNumber: "0214-0104889210",
      iban: "PK82MEZN0002140104889210",
      branchCode: "0214"
    }
  },

  featureFlags: [
    { key: "ff_bunny_watermarking", name: "Dynamic Video Watermarking", description: "Injects floating user ID and IP onto Bunny Stream video player", enabled: true, audit: "Rule 4 Protected" },
    { key: "ff_trial_system", name: "One-Time Free Trial Review Queue", description: "Enforces hardware-fingerprinted single-course trial access", enabled: true, audit: "Security Enforcement" },
    { key: "ff_manual_renewals", name: "Enforce Manual Subscriptions (DEC-026)", description: "Prohibits automatic recurring credit card deductions without student consent", enabled: true, audit: "Mandatory Invariant" },
    { key: "ff_homepage_shelves", name: "Dynamic Storefront Shelves", description: "Enforces 8-course shelf limit per category (DEC-025)", enabled: true, audit: "Design System" },
    { key: "ff_maintenance_mode", name: "Platform Emergency Maintenance Mode", description: "Instantly locks all student routes with maintenance screen", enabled: false, audit: "Owner Only" }
  ]
};
