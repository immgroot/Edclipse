import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function seedLocalQA() {
  console.log("🌱 Starting Local QA Database Seed...");

  // 1. Site Settings
  await prisma.siteSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      siteName: "Edclipse",
      siteDescription: "Private Engineering & Learning Ecosystem",
      defaultPlaybackSpeed: 1.0,
      autoplayNext: true,
    },
  });
  console.log("✅ Site settings seeded.");

  // Password hashes
  const adminPasswordHash = await bcrypt.hash("AdminPassword123!", 10);
  const supportPasswordHash = await bcrypt.hash("SupportPassword123!", 10);
  const billingPasswordHash = await bcrypt.hash("BillingPassword123!", 10);
  const studentPasswordHash = await bcrypt.hash("StudentPassword123!", 10);

  // 2. Super Admin User
  const superAdmin = await prisma.user.upsert({
    where: { email: "admin@edclipse.local" },
    update: {
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      passwordHash: adminPasswordHash,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
      superAdminClaimedAt: new Date(),
    },
    create: {
      email: "admin@edclipse.local",
      name: "Super Admin",
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      passwordHash: adminPasswordHash,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
      superAdminClaimedAt: new Date(),
      pricingRegion: "GLOBAL",
      walletCurrency: "USD",
    },
  });
  console.log(`✅ Super Admin created: ${superAdmin.email} (${superAdmin.role})`);

  // 3. Support Agent User
  const supportAgent = await prisma.user.upsert({
    where: { email: "support@edclipse.local" },
    update: {
      role: "SUPPORT_AGENT",
      status: "ACTIVE",
      passwordHash: supportPasswordHash,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
    },
    create: {
      email: "support@edclipse.local",
      name: "Dizzy Support",
      role: "SUPPORT_AGENT",
      status: "ACTIVE",
      passwordHash: supportPasswordHash,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
      pricingRegion: "GLOBAL",
      walletCurrency: "USD",
    },
  });
  console.log(`✅ Support Agent created: ${supportAgent.email} (${supportAgent.role})`);

  // 4. Billing / Platform Admin User
  const billingAdmin = await prisma.user.upsert({
    where: { email: "billing@edclipse.local" },
    update: {
      role: "BILLING_ADMIN",
      status: "ACTIVE",
      passwordHash: billingPasswordHash,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
    },
    create: {
      email: "billing@edclipse.local",
      name: "Billing Admin",
      role: "BILLING_ADMIN",
      status: "ACTIVE",
      passwordHash: billingPasswordHash,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
      pricingRegion: "GLOBAL",
      walletCurrency: "USD",
    },
  });
  console.log(`✅ Billing Admin created: ${billingAdmin.email} (${billingAdmin.role})`);

  // 5. Student Learner User (Zero balance wallet on Era 1 for Region Change testing)
  const student = await prisma.user.upsert({
    where: { email: "student@edclipse.local" },
    update: {
      role: "STUDENT",
      status: "ACTIVE",
      passwordHash: studentPasswordHash,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
      pricingRegion: "PK",
      walletCurrency: "PKR",
      walletBalanceMinor: 0,
    },
    create: {
      email: "student@edclipse.local",
      name: "Alex Learner",
      role: "STUDENT",
      status: "ACTIVE",
      passwordHash: studentPasswordHash,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      mfaEnabled: false,
      pricingRegion: "PK",
      walletCurrency: "PKR",
      walletBalanceMinor: 0,
    },
  });
  console.log(`✅ Student created: ${student.email} (${student.role})`);

  // Seed active WalletEra for student
  await prisma.walletEra.upsert({
    where: {
      userId_eraNumber: {
        userId: student.id,
        eraNumber: 1,
      },
    },
    update: {
      region: "PK",
      currency: "PKR",
      closedAt: null,
      closingBalanceMinor: 0,
    },
    create: {
      userId: student.id,
      eraNumber: 1,
      region: "PK",
      currency: "PKR",
      openedAt: new Date(),
      closedAt: null,
      closingBalanceMinor: 0,
      reason: "Initial regional onboarding",
    },
  });
  console.log("✅ Student WalletEra 1 created (Zero-balance, PKR).");

  // 6. 16 Realistic Courses across varied disciplines
  const courseTemplates = [
    {
      title: "Advanced Penetration Testing & Exploit Development",
      slug: "advanced-penetration-testing",
      category: "Cybersecurity",
      description: "In-depth offensive security, memory exploitation, modern bypasses, and enterprise red-teaming methodologies.",
      thumbnail: "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=800&auto=format&fit=crop&q=80",
      priceMinor: 4900,
      pricePKRMinor: 1400000,
      priceINRMinor: 420000,
      lecturesCount: 6,
    },
    {
      title: "Full-Stack Next.js 15 & React Server Components",
      slug: "full-stack-nextjs-15",
      category: "Full Stack Development",
      description: "Architect high-performance web applications using Next.js 15 App Router, Server Actions, streaming SSR, and edge rendering.",
      thumbnail: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800&auto=format&fit=crop&q=80",
      priceMinor: 3900,
      pricePKRMinor: 1100000,
      priceINRMinor: 330000,
      lecturesCount: 6,
    },
    {
      title: "Cloud Architecture on AWS: Enterprise Scalability",
      slug: "cloud-architecture-aws",
      category: "Cloud Architecture",
      description: "Master multi-region high-availability designs, VPC peering, IAM zero-trust boundaries, and serverless architectures.",
      thumbnail: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=800&auto=format&fit=crop&q=80",
      priceMinor: 5500,
      pricePKRMinor: 1600000,
      priceINRMinor: 470000,
      lecturesCount: 6,
    },
    {
      title: "Kubernetes & Production DevOps Infrastructure",
      slug: "kubernetes-production-devops",
      category: "DevOps & SRE",
      description: "Production container orchestration with K8s, Helm, GitOps ArgoCD workflows, service meshes, and autoscaling.",
      thumbnail: "https://images.unsplash.com/photo-1667372393119-3d4c48d07fc9?w=800&auto=format&fit=crop&q=80",
      priceMinor: 4500,
      pricePKRMinor: 1300000,
      priceINRMinor: 380000,
      lecturesCount: 6,
    },
    {
      title: "Deep Learning & Neural Networks from Scratch",
      slug: "deep-learning-neural-networks",
      category: "Artificial Intelligence",
      description: "Construct backpropagation engines, CNNs, Transformers, and LLM fine-tuning pipelines using PyTorch.",
      thumbnail: "https://images.unsplash.com/photo-1677442136019-21780ecad995?w=800&auto=format&fit=crop&q=80",
      priceMinor: 5900,
      pricePKRMinor: 1700000,
      priceINRMinor: 500000,
      lecturesCount: 6,
    },
    {
      title: "Distributed Systems & Event-Driven Microservices",
      slug: "distributed-systems-microservices",
      category: "Systems Engineering",
      description: "Saga patterns, event sourcing with Kafka, distributed consensus with Raft, and fault-tolerant architecture.",
      thumbnail: "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=800&auto=format&fit=crop&q=80",
      priceMinor: 4800,
      pricePKRMinor: 1350000,
      priceINRMinor: 410000,
      lecturesCount: 6,
    },
    {
      title: "Modern Mobile Development with Flutter & Dart",
      slug: "mobile-development-flutter",
      category: "Mobile Development",
      description: "Cross-platform high-performance native iOS and Android application engineering with clean Bloc architecture.",
      thumbnail: "https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?w=800&auto=format&fit=crop&q=80",
      priceMinor: 3500,
      pricePKRMinor: 1000000,
      priceINRMinor: 300000,
      lecturesCount: 6,
    },
    {
      title: "Database Engineering: PostgreSQL Internals & Performance",
      slug: "database-engineering-postgresql",
      category: "Database Engineering",
      description: "Query planner optimization, MVCC internals, custom B-tree indexing, WAL logging, and partition sharding.",
      thumbnail: "https://images.unsplash.com/photo-1544383835-bda2bc66a55d?w=800&auto=format&fit=crop&q=80",
      priceMinor: 4200,
      pricePKRMinor: 1200000,
      priceINRMinor: 360000,
      lecturesCount: 6,
    },
    {
      title: "Applied Cryptography & Zero-Knowledge Proofs",
      slug: "applied-cryptography-zkp",
      category: "Cryptography",
      description: "Elliptic curve math, zk-SNARKs, zk-STARKs, threshold cryptography, and post-quantum encryption standards.",
      thumbnail: "https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=800&auto=format&fit=crop&q=80",
      priceMinor: 6200,
      pricePKRMinor: 1800000,
      priceINRMinor: 530000,
      lecturesCount: 6,
    },
    {
      title: "Linux Kernel Development & Device Drivers",
      slug: "linux-kernel-development",
      category: "Systems Engineering",
      description: "Kernel modules, interrupt handling, DMA memory mapping, eBPF tracing, and char/block device driver development.",
      thumbnail: "https://images.unsplash.com/photo-1629654297299-c8506221ca97?w=800&auto=format&fit=crop&q=80",
      priceMinor: 5800,
      pricePKRMinor: 1650000,
      priceINRMinor: 490000,
      lecturesCount: 6,
    },
    {
      title: "High-Frequency Trading Architecture with Rust",
      slug: "high-frequency-trading-rust",
      category: "Systems Engineering",
      description: "Sub-microsecond order books, lock-free queues, kernel bypass with DPDK, and deterministic memory layouts.",
      thumbnail: "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=800&auto=format&fit=crop&q=80",
      priceMinor: 7500,
      pricePKRMinor: 2100000,
      priceINRMinor: 640000,
      lecturesCount: 6,
    },
    {
      title: "Enterprise UI/UX Design Systems & Motion",
      slug: "enterprise-ui-ux-design-systems",
      category: "UI/UX Design",
      description: "Multi-brand design tokens, accessible component architectures (WCAG AAA), and fluid interactive animation.",
      thumbnail: "https://images.unsplash.com/photo-1507238691740-187a5b1d37b8?w=800&auto=format&fit=crop&q=80",
      priceMinor: 3200,
      pricePKRMinor: 900000,
      priceINRMinor: 270000,
      lecturesCount: 6,
    },
    {
      title: "Graph Neural Networks & Geometric Deep Learning",
      slug: "graph-neural-networks",
      category: "Artificial Intelligence",
      description: "Message passing algorithms, node classification, graph transformers, and molecular property prediction.",
      thumbnail: "https://images.unsplash.com/photo-1509228468518-180dd4864904?w=800&auto=format&fit=crop&q=80",
      priceMinor: 5100,
      pricePKRMinor: 1450000,
      priceINRMinor: 430000,
      lecturesCount: 6,
    },
    {
      title: "Site Reliability Engineering: Observability & Resilience",
      slug: "sre-observability-resilience",
      category: "DevOps & SRE",
      description: "OpenTelemetry instrumentation, distributed tracing, error budgeting, chaos engineering, and incident drills.",
      thumbnail: "https://images.unsplash.com/photo-1504639725590-34d0984388bd?w=800&auto=format&fit=crop&q=80",
      priceMinor: 4400,
      pricePKRMinor: 1250000,
      priceINRMinor: 370000,
      lecturesCount: 6,
    },
    {
      title: "Autonomous Agentic AI Workflows & Tool Calling",
      slug: "autonomous-agentic-ai-workflows",
      category: "Artificial Intelligence",
      description: "State-machine agent loops, reflection patterns, multi-agent debate, code execution environments, and evaluation suites.",
      thumbnail: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=80",
      priceMinor: 5600,
      pricePKRMinor: 1600000,
      priceINRMinor: 480000,
      lecturesCount: 6,
    },
    {
      title: "Network Defense, SOC Automation & Threat Hunting",
      slug: "network-defense-soc-automation",
      category: "Cybersecurity",
      description: "Zeek & Suricata network analysis, SIEM rule tuning, SOAR playbooks, memory forensics, and adversary tracking.",
      thumbnail: "https://images.unsplash.com/photo-1563986768609-322da13575f3?w=800&auto=format&fit=crop&q=80",
      priceMinor: 4700,
      pricePKRMinor: 1350000,
      priceINRMinor: 400000,
      lecturesCount: 6,
    },
  ];

  console.log(`Seeding ${courseTemplates.length} courses...`);

  const createdCourses = [];

  for (let i = 0; i < courseTemplates.length; i++) {
    const tmpl = courseTemplates[i];
    const course = await prisma.course.upsert({
      where: { slug: tmpl.slug },
      update: {
        title: tmpl.title,
        category: tmpl.category,
        description: tmpl.description,
        thumbnailUrl: tmpl.thumbnail,
        priceMinor: tmpl.priceMinor,
        pricePKRMinor: tmpl.pricePKRMinor,
        priceINRMinor: tmpl.priceINRMinor,
        status: "PUBLISHED",
        sortOrder: i + 1,
      },
      create: {
        title: tmpl.title,
        slug: tmpl.slug,
        category: tmpl.category,
        description: tmpl.description,
        thumbnailUrl: tmpl.thumbnail,
        priceMinor: tmpl.priceMinor,
        pricePKRMinor: tmpl.pricePKRMinor,
        priceINRMinor: tmpl.priceINRMinor,
        currency: "USD",
        status: "PUBLISHED",
        sortOrder: i + 1,
        sections: {
          create: [
            {
              title: "Module 1: Core Fundamentals & Principles",
              description: "Foundational architecture, tooling, and environment setup.",
              sortOrder: 1,
              status: "PUBLISHED",
              lectures: {
                create: [
                  {
                    title: "1.1 Architectural Foundations & Philosophy",
                    description: "High-level overview of design paradigms and engineering tradeoffs.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
                    duration: 420,
                    sortOrder: 1,
                    status: "PUBLISHED",
                  },
                  {
                    title: "1.2 Environment Setup & Workspace Configuration",
                    description: "Step-by-step guidance on tooling and reproducible developer sandboxes.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
                    duration: 540,
                    sortOrder: 2,
                    status: "PUBLISHED",
                  },
                  {
                    title: "1.3 Deep Dive into Core Mechanics",
                    description: "Deconstructing core primitives through live implementation examples.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
                    duration: 610,
                    sortOrder: 3,
                    status: "PUBLISHED",
                  },
                ],
              },
            },
            {
              title: "Module 2: Advanced Implementation & Production Patterns",
              description: "Resilience, performance optimization, and enterprise deployments.",
              sortOrder: 2,
              status: "PUBLISHED",
              lectures: {
                create: [
                  {
                    title: "2.1 Production Hardening & Security Controls",
                    description: "Threat models, access boundaries, and failure mode analysis.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyBlazes.mp4",
                    duration: 480,
                    sortOrder: 1,
                    status: "PUBLISHED",
                  },
                  {
                    title: "2.2 Performance Benchmarking & Diagnostic Profiling",
                    description: "Measuring latency percentiles, memory pressure, and flame graphs.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4",
                    duration: 590,
                    sortOrder: 2,
                    status: "PUBLISHED",
                  },
                  {
                    title: "2.3 Capstone Case Study & Real-World Synthesis",
                    description: "Full end-to-end integration and post-mortem evaluation.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4",
                    duration: 720,
                    sortOrder: 3,
                    status: "PUBLISHED",
                  },
                ],
              },
            },
          ],
        },
      },
      include: {
        sections: {
          include: {
            lectures: true,
          },
        },
      },
    });

    createdCourses.push(course);
  }

  console.log(`✅ ${createdCourses.length} courses loaded with sections and lectures.`);

  // 7. Student Enrollments & Varied Progress States
  // - Courses 0-4: COMPLETED (All 6 lectures completed)
  // - Courses 5-10: IN PROGRESS (Some lectures completed, some partially watched)
  // - Courses 11-15: NOT STARTED (0 progress)
  console.log("Enrolling student and setting up realistic progress distribution...");

  for (let i = 0; i < createdCourses.length; i++) {
    const course = createdCourses[i];
    const allLectures = course.sections.flatMap((s) => s.lectures);

    // Create or update enrollment
    await prisma.enrollment.upsert({
      where: {
        id: `enrollment_qa_${student.id}_${course.id}`,
      },
      update: {
        status: "ACTIVE",
        isUnlimited: true,
      },
      create: {
        id: `enrollment_qa_${student.id}_${course.id}`,
        userId: student.id,
        courseId: course.id,
        enrollmentType: i % 2 === 0 ? "PAID" : "FREE_ALLOWANCE",
        status: "ACTIVE",
        isUnlimited: true,
        consumesFreeSlot: false,
      },
    });

    if (i < 5) {
      // COMPLETED: 100% of lectures completed
      for (const lec of allLectures) {
        await prisma.progress.upsert({
          where: {
            userId_lectureId: {
              userId: student.id,
              lectureId: lec.id,
            },
          },
          update: {
            completed: true,
            currentPosition: lec.duration,
            duration: lec.duration,
            lastWatchedAt: new Date(Date.now() - (i + 1) * 3600 * 1000 * 24),
          },
          create: {
            userId: student.id,
            lectureId: lec.id,
            completed: true,
            currentPosition: lec.duration,
            duration: lec.duration,
            lastWatchedAt: new Date(Date.now() - (i + 1) * 3600 * 1000 * 24),
          },
        });
      }
    } else if (i < 11) {
      // IN PROGRESS: First 2 lectures completed, 3rd in progress, rest unstarted
      for (let j = 0; j < allLectures.length; j++) {
        const lec = allLectures[j];
        if (j < 2) {
          await prisma.progress.upsert({
            where: {
              userId_lectureId: {
                userId: student.id,
                lectureId: lec.id,
              },
            },
            update: {
              completed: true,
              currentPosition: lec.duration,
              duration: lec.duration,
              lastWatchedAt: new Date(),
            },
            create: {
              userId: student.id,
              lectureId: lec.id,
              completed: true,
              currentPosition: lec.duration,
              duration: lec.duration,
              lastWatchedAt: new Date(),
            },
          });
        } else if (j === 2) {
          await prisma.progress.upsert({
            where: {
              userId_lectureId: {
                userId: student.id,
                lectureId: lec.id,
              },
            },
            update: {
              completed: false,
              currentPosition: Math.floor(lec.duration * 0.45),
              duration: lec.duration,
              lastWatchedAt: new Date(),
            },
            create: {
              userId: student.id,
              lectureId: lec.id,
              completed: false,
              currentPosition: Math.floor(lec.duration * 0.45),
              duration: lec.duration,
              lastWatchedAt: new Date(),
            },
          });
        }
      }
    }
    // Else (i >= 11): NOT STARTED -> 0 progress records
  }
  console.log("✅ Student enrollments created: 5 Completed, 6 In Progress, 5 Not Started (Total: 16).");

  // 8. Support Tickets with realistic messages and internal notes
  console.log("Seeding Support Tickets...");

  // Ticket 1: Open Payment Ticket with Internal Notes
  const ticket1 = await prisma.supportConversation.create({
    data: {
      userId: student.id,
      subject: "Payment verification for course enrollment",
      category: "PAYMENT",
      status: "OPEN",
      priority: "HIGH",
      assignedToStaffId: supportAgent.id,
      lastStudentReadAt: new Date(Date.now() - 30 * 60 * 1000),
      lastStaffReadAt: new Date(),
      messages: {
        create: [
          {
            senderId: student.id,
            senderType: "USER",
            body: "Hello Support! I just submitted an offline deposit via Meezan Bank for the Penetration Testing curriculum. Can you please verify my reference slip?",
            isInternalNote: false,
            createdAt: new Date(Date.now() - 120 * 60 * 1000),
          },
          {
            senderId: supportAgent.id,
            senderType: "STAFF",
            body: "Hi Alex! Thank you for reaching out. We have received your slip reference #MZ-449102 and our team is cross-referencing it against the clearing house statement.",
            isInternalNote: false,
            createdAt: new Date(Date.now() - 90 * 60 * 1000),
          },
          {
            senderId: supportAgent.id,
            senderType: "STAFF",
            body: "[INTERNAL NOTE] Reference slip verified against branch statement. Transfer amount is PKR 14,000. Verified clearing batch #7719. Ready for final approval once billing releases hold.",
            isInternalNote: true,
            createdAt: new Date(Date.now() - 80 * 60 * 1000),
          },
        ],
      },
    },
  });
  console.log(`✅ Ticket 1 created: #${ticket1.id.slice(-6)} - "${ticket1.subject}"`);

  // Ticket 2: Open Wallet Ticket
  const ticket2 = await prisma.supportConversation.create({
    data: {
      userId: student.id,
      subject: "Regional currency and wallet era inquiry",
      category: "WALLET",
      status: "OPEN",
      priority: "NORMAL",
      assignedToStaffId: null,
      lastStudentReadAt: new Date(Date.now() - 15 * 60 * 1000),
      lastStaffReadAt: null,
      messages: {
        create: [
          {
            senderId: student.id,
            senderType: "USER",
            body: "I am planning an extended study semester abroad. If my region changes, will my completed courses and active certificates remain accessible?",
            isInternalNote: false,
            createdAt: new Date(Date.now() - 40 * 60 * 1000),
          },
          {
            senderId: supportAgent.id,
            senderType: "STAFF",
            body: "[INTERNAL NOTE] Student currently has zero wallet balance on Era 1. Changing region to GLOBAL will close Era 1 and instantiate Era 2 in USD without losing course entitlements.",
            isInternalNote: true,
            createdAt: new Date(Date.now() - 20 * 60 * 1000),
          },
        ],
      },
    },
  });
  console.log(`✅ Ticket 2 created: #${ticket2.id.slice(-6)} - "${ticket2.subject}"`);

  // Ticket 3: Resolved Technical Ticket
  const ticket3 = await prisma.supportConversation.create({
    data: {
      userId: student.id,
      subject: "Video stream player buffer in Firefox",
      category: "TECHNICAL",
      status: "RESOLVED",
      priority: "NORMAL",
      assignedToStaffId: supportAgent.id,
      resolvedAt: new Date(Date.now() - 5 * 60 * 1000),
      resolvedByStaffId: supportAgent.id,
      lastStudentReadAt: new Date(Date.now() - 2 * 60 * 1000),
      lastStaffReadAt: new Date(Date.now() - 4 * 60 * 1000),
      messages: {
        create: [
          {
            senderId: student.id,
            senderType: "USER",
            body: "During Lecture 1.2, video playback stalled at 04:12 with an HLS network timeout.",
            isInternalNote: false,
            createdAt: new Date(Date.now() - 180 * 60 * 1000),
          },
          {
            senderId: supportAgent.id,
            senderType: "STAFF",
            body: "We flushed the edge CDN cache node for that segment and re-encoded the adaptive bitrate ladder. Could you try reloading?",
            isInternalNote: false,
            createdAt: new Date(Date.now() - 120 * 60 * 1000),
          },
          {
            senderId: student.id,
            senderType: "USER",
            body: "Confirmed! It plays smoothly now at 1080p. Thank you so much!",
            isInternalNote: false,
            createdAt: new Date(Date.now() - 10 * 60 * 1000),
          },
        ],
      },
    },
  });
  console.log(`✅ Ticket 3 created: #${ticket3.id.slice(-6)} - "${ticket3.subject}"`);

  console.log("\n🎉 ALL LOCAL QA TEST DATA SEEDED SUCCESSFULLY!");
}

seedLocalQA()
  .catch((e) => {
    console.error("❌ Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
