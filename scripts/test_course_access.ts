import { prisma } from '../src/lib/db';
import { resolveCourseAccess } from '../src/lib/course-access-resolver';

async function main() {
  const user = await prisma.user.findUnique({
    where: { email: 'pakeropasko@gmail.com' },
  });
  if (!user) throw new Error('User not found');

  const courses = await prisma.course.findMany();
  for (const c of courses) {
    const access = await resolveCourseAccess(user.id, c.id, user.role);
    console.log(`COURSE: ${c.title} (${c.slug}, price: $${c.priceMinor / 100})`);
    console.log('ACCESS RESULT:', JSON.stringify(access, null, 2));
    console.log('--------------------------------------------------');
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
