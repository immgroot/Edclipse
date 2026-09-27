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

async function main() {
  const total = await prisma.lecture.count();
  console.log("Total lectures in DB:", total);

  const published = await prisma.lecture.count({ where: { status: "PUBLISHED" } });
  console.log("Published lectures:", published);

  const bunnyLectures = await prisma.lecture.findMany({
    where: { videoProvider: "bunny" },
    select: { id: true, title: true, videoProvider: true, videoUrl: true, videoMetadata: true, status: true }
  });
  console.log("Bunny lectures:", JSON.stringify(bunnyLectures, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
