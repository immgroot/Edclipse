import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const totalLectures = await prisma.lecture.count();
  const byProvider = await prisma.lecture.groupBy({
    by: ['videoProvider'],
    _count: { id: true },
  });
  console.log('TOTAL_LECTURES:', totalLectures);
  console.log('BY_PROVIDER:', JSON.stringify(byProvider, null, 2));

  const googleLectures = await prisma.lecture.findMany({
    where: {
      OR: [
        { videoProvider: 'google-drive' },
        { videoUrl: { contains: 'drive.google.com' } },
        { googleDriveId: { not: null } },
      ],
    },
    select: {
      id: true,
      title: true,
      videoProvider: true,
      videoUrl: true,
      googleDriveId: true,
      bunnyVideoId: true,
      sectionId: true,
    },
  });

  console.log('GOOGLE_LECTURES_COUNT:', googleLectures.length);
  if (googleLectures.length > 0) {
    console.log('GOOGLE_LECTURES_SAMPLE:', JSON.stringify(googleLectures.slice(0, 5), null, 2));
  }

  // Also check bunny lectures
  const bunnyLectures = await prisma.lecture.findMany({
    where: {
      OR: [
        { videoProvider: 'bunny' },
        { bunnyVideoId: { not: null } },
      ],
    },
    select: {
      id: true,
      title: true,
      videoProvider: true,
      bunnyVideoId: true,
      bunnyLibraryId: true,
    },
  });
  console.log('BUNNY_LECTURES_COUNT:', bunnyLectures.length);
}

main()
  .catch((err) => {
    console.error('Audit failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
