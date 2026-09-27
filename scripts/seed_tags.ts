import fs from "fs";

if (!process.env.DATABASE_URL && fs.existsSync(".env")) {
  const envContent = fs.readFileSync(".env", "utf8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#") && trimmed.includes("=")) {
      const idx = trimmed.indexOf("=");
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      process.env[key] = val;
    }
  }
}

import { prisma } from "../src/lib/db";

const DEFAULT_TAGS = [
  { name: "Cybersecurity", color: "violet" },
  { name: "Ethical Hacking", color: "rose" },
  { name: "Networking", color: "cyan" },
  { name: "Linux", color: "emerald" },
  { name: "Web Security", color: "amber" },
  { name: "Python", color: "blue" },
  { name: "Beginner", color: "emerald" },
  { name: "Intermediate", color: "amber" },
  { name: "Advanced", color: "rose" },
  { name: "Certification", color: "violet" },
];

async function main() {
  console.log("Seeding / ensuring initial tags...");
  for (const t of DEFAULT_TAGS) {
    const slug = t.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    await prisma.tag.upsert({
      where: { slug },
      update: { name: t.name, color: t.color },
      create: {
        name: t.name,
        slug,
        color: t.color,
      },
    });
  }

  const allTags = await prisma.tag.findMany();
  console.log(`Initialized ${allTags.length} tags in database.`);

  const courses = await prisma.course.findMany({
    include: { courseTags: true },
  });

  console.log(`Found ${courses.length} courses in database.`);

  for (const course of courses) {
    if (course.courseTags.length === 0) {
      // Parse legacy tags or category or title keywords
      const keywords = [
        ...(course.tags ? course.tags.split(",").map(s => s.trim().toLowerCase()) : []),
        course.category ? course.category.toLowerCase() : "",
        ...course.title.toLowerCase().split(/\s+/),
      ].filter(Boolean);

      const matchingTags = allTags.filter(tag => {
        const slug = tag.slug;
        const nameLower = tag.name.toLowerCase();
        return keywords.some(kw => kw.includes(slug) || kw.includes(nameLower) || slug.includes(kw));
      });

      // Default to at least Cybersecurity & Ethical Hacking if none matched
      const tagsToAssign = matchingTags.length > 0 
        ? matchingTags 
        : allTags.filter(t => t.slug === "cybersecurity" || t.slug === "ethical-hacking" || t.slug === "beginner");

      for (const tag of tagsToAssign) {
        await prisma.courseTag.upsert({
          where: {
            courseId_tagId: {
              courseId: course.id,
              tagId: tag.id,
            },
          },
          update: {},
          create: {
            courseId: course.id,
            tagId: tag.id,
          },
        });
      }
      console.log(`Assigned ${tagsToAssign.length} tags to course "${course.title}".`);
    }
  }

  // Also verify/initialize SiteSetting default record
  const currentSettings = await prisma.siteSetting.findUnique({ where: { id: "default" } });
  if (currentSettings) {
    await prisma.siteSetting.update({
      where: { id: "default" },
      data: {
        tagline: currentSettings.tagline || "Premium learning. Within reach.",
        supportDisplayName: currentSettings.supportDisplayName || "Edclipse Support",
        supportEmail: currentSettings.supportEmail || "support@edclipse.com",
        discordInviteUrl: currentSettings.discordInviteUrl || currentSettings.discordSupportUrl || "https://discord.gg/edclipse",
        discordButtonLabel: currentSettings.discordButtonLabel || "Join Discord",
        copyrightText: currentSettings.copyrightText || "© 2026 Edclipse. All rights reserved.",
        contactEmail: currentSettings.contactEmail || "support@edclipse.com",
        supportOfflineMessage: currentSettings.supportOfflineMessage || "Our support team will reply when available.",
      }
    });
    console.log("Updated SiteSetting default with authoritative central values.");
  }

  console.log("Seeding completed successfully.");
}

main().catch(console.error).finally(() => prisma.$disconnect());
