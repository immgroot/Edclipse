const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  console.log("Seeding database...");

  // 1. Create or get Admin & Student users
  let admin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (!admin) {
    admin = await prisma.user.create({
      data: {
        role: "ADMIN",
        name: "Admin User",
      },
    });
  }

  let student = await prisma.user.findFirst({ where: { role: "STUDENT" } });
  if (!student) {
    student = await prisma.user.create({
      data: {
        role: "STUDENT",
        name: "Student Learner",
      },
    });
  }

  // 2. Create Site Settings
  await prisma.siteSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      siteName: "VAULT LEARN",
      siteDescription: "Private Personal Learning Space",
      defaultPlaybackSpeed: 1.0,
      autoplayNext: true,
    },
  });

  // 3. Create Sample Course: Complete Ethical Hacking
  const existingCourse = await prisma.course.findUnique({
    where: { slug: "ethical-hacking" },
  });

  if (!existingCourse) {
    const course = await prisma.course.create({
      data: {
        title: "Complete Ethical Hacking: Penetration Testing & Defense",
        slug: "ethical-hacking",
        description: "Master modern cybersecurity, penetration testing, lab setup with Kali Linux, vulnerability scanning, network traffic analysis, and ethical defense strategies.",
        category: "Cybersecurity",
        tags: "Ethical Hacking, Kali Linux, Networking, Penetration Testing",
        thumbnailUrl: "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=800&auto=format&fit=crop&q=80",
        status: "PUBLISHED",
        sortOrder: 1,
        sections: {
          create: [
            {
              title: "Section 1: Course Introduction & Orientation",
              description: "Getting oriented with course methodology, safety, and ethics.",
              sortOrder: 1,
              status: "PUBLISHED",
              lectures: {
                create: [
                  {
                    title: "Teaser - Modern Threat Landscape",
                    description: "An overview of contemporary cyber threats and why hands-on lab practice is crucial.",
                    videoProvider: "google-drive",
                    videoUrl: "https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view",
                    duration: 380, // 6m 20s
                    sortOrder: 1,
                    status: "PUBLISHED",
                  },
                  {
                    title: "Course Introduction & Lab Architecture",
                    description: "Detailed walkthrough of the isolated network environment we will build.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
                    duration: 410, // 6m 50s
                    sortOrder: 2,
                    status: "PUBLISHED",
                  },
                  {
                    title: "What Is Ethical Hacking & Scopes of Engagement",
                    description: "Understanding legal permissions, rules of engagement, and reporting.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
                    duration: 520, // 8m 40s
                    sortOrder: 3,
                    status: "PUBLISHED",
                  },
                ],
              },
            },
            {
              title: "Section 2: Setting up a Hacking Lab",
              description: "Build an isolated virtual penetration testing laboratory on your workstation.",
              sortOrder: 2,
              status: "PUBLISHED",
              lectures: {
                create: [
                  {
                    title: "Update Notice & Software Requirements",
                    description: "Prerequisites: VirtualBox or VMware Workstation, ISO downloads, and minimum hardware specs.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
                    duration: 300, // 5m 00s
                    sortOrder: 1,
                    status: "PUBLISHED",
                  },
                  {
                    title: "Lab Architecture & Network Topology",
                    description: "Configuring NAT Networks, host-only adapters, and isolating target machines.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyBlazes.mp4",
                    duration: 540, // 9m 00s
                    sortOrder: 2,
                    status: "PUBLISHED",
                  },
                  {
                    title: "Installing Kali Linux as a VM on Windows",
                    description: "Step-by-step setup of Kali Linux inside VirtualBox, guest additions, and display resolution.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
                    duration: 556, // 9m 16s (user's exact example: 7:42 / 9:16!)
                    sortOrder: 3,
                    status: "PUBLISHED",
                  },
                  {
                    title: "Installing Kali Linux on macOS & Linux",
                    description: "Alternative virtualization steps for Apple Silicon UTM/VMware and Linux KVM.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4",
                    duration: 620, // 10m 20s
                    sortOrder: 4,
                    status: "PUBLISHED",
                  },
                  {
                    title: "Setting up Metasploitable 2 Target Machine",
                    description: "Deploying an intentionally vulnerable Linux VM to practice exploits safely.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
                    duration: 730, // 12m 10s
                    sortOrder: 5,
                    status: "PUBLISHED",
                  },
                ],
              },
            },
            {
              title: "Section 3: Linux Command Line Mastery for Pentesters",
              description: "Command line operations, grep, bash scripting, file permissions, and process management.",
              sortOrder: 3,
              status: "PUBLISHED",
              lectures: {
                create: [
                  {
                    title: "Essential Terminal Commands & Navigation",
                    description: "Mastering ls, cd, cat, grep, awk, and piped standard streams.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/WeAreGoingOnBullrun.mp4",
                    duration: 480, // 8m 00s
                    sortOrder: 1,
                    status: "PUBLISHED",
                  },
                  {
                    title: "Managing Permissions & Sudo Privileges",
                    description: "chmod, chown, SUID bits, and understanding privilege escalation vectors.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/WhatCarCanYouGetForAGrand.mp4",
                    duration: 510, // 8m 30s
                    sortOrder: 2,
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

    // Also create course #2 for multi-course dashboard view
    const course2 = await prisma.course.create({
      data: {
        title: "Full-Stack System Architecture & Cloud Engineering",
        slug: "fullstack-system-architecture",
        description: "Deep dive into distributed systems, Docker containerization, PostgreSQL optimization, Redis caching, and resilient APIs.",
        category: "Software Engineering",
        tags: "Architecture, Systems, Docker, Databases",
        thumbnailUrl: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=800&auto=format&fit=crop&q=80",
        status: "PUBLISHED",
        sortOrder: 2,
        sections: {
          create: [
            {
              title: "Section 1: Foundations of Scalable Web Architecture",
              description: "Monolith vs Microservices and Data tier separation.",
              sortOrder: 1,
              status: "PUBLISHED",
              lectures: {
                create: [
                  {
                    title: "Architectural Patterns & Latency Budgets",
                    description: "Designing for P99 latency and fault tolerance.",
                    videoProvider: "direct",
                    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
                    duration: 610,
                    sortOrder: 1,
                    status: "PUBLISHED",
                  },
                ],
              },
            },
          ],
        },
      },
    });

    // Populate realistic progress for student to match prompt's example:
    // "Installing Kali Linux as a VM on Windows", Last position: 07:42, Continue from 7:42!
    const allLectures = course.sections.flatMap((s) => s.lectures);
    // Mark first 4 lectures as completed
    for (let i = 0; i < 4; i++) {
      await prisma.progress.create({
        data: {
          userId: student.id,
          lectureId: allLectures[i].id,
          currentPosition: allLectures[i].duration,
          duration: allLectures[i].duration,
          completed: true,
          lastWatchedAt: new Date(Date.now() - (4 - i) * 3600 * 1000),
        },
      });
    }

    // Set lecture 5 ("Installing Kali Linux as a VM on Windows") as in-progress at 462 seconds (7:42)
    const kaliLecture = allLectures.find((l) => l.title.includes("Kali Linux as a VM on Windows"));
    if (kaliLecture) {
      await prisma.progress.create({
        data: {
          userId: student.id,
          lectureId: kaliLecture.id,
          currentPosition: 462, // 7:42
          duration: 556,
          completed: false,
          lastWatchedAt: new Date(),
        },
      });

      // Add a sample note at 07:42
      await prisma.note.create({
        data: {
          userId: student.id,
          lectureId: kaliLecture.id,
          courseId: course.id,
          timestamp: 462,
          content: "Important: Ensure VT-x / AMD-V virtualization is enabled in BIOS before launching VM.",
        },
      });

      // Bookmark this lecture
      await prisma.bookmark.create({
        data: {
          userId: student.id,
          lectureId: kaliLecture.id,
          courseId: course.id,
        },
      });

      // Add sample study material attachment
      await prisma.attachment.create({
        data: {
          lectureId: kaliLecture.id,
          title: "Kali Linux Cheatsheet & VM Setup Commands.pdf",
          fileUrl: "https://www.kali.org/docs/",
          fileType: "pdf",
          fileSize: "1.2 MB",
        },
      });
    }

    console.log("Sample courses and student progress seeded successfully.");
  }

  console.log("Seed complete!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
