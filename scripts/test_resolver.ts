import { prisma } from '../src/lib/db';
import { resolveUserSubscription, syncUserMembership } from '../src/lib/subscription-resolver';

async function main() {
  const user = await prisma.user.findUnique({
    where: { email: 'pakeropasko@gmail.com' },
    select: { id: true, email: true, membershipType: true, freeCourseAllowance: true },
  });
  console.log('BEFORE SYNC:', user);

  if (user) {
    const resolved = await resolveUserSubscription(user.id);
    console.log('RESOLVED STATE:', JSON.stringify(resolved, null, 2));

    const synced = await syncUserMembership(user.id);
    console.log('SYNCED STATE:', JSON.stringify(synced, null, 2));

    const refreshedUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, email: true, membershipType: true, freeCourseAllowance: true },
    });
    console.log('AFTER SYNC IN DB:', refreshedUser);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
