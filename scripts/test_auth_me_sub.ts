import { prisma } from '../src/lib/db';
import { getUserSubscriptionAndAllowance } from '../src/lib/auth-server';

async function main() {
  const user = await prisma.user.findUnique({
    where: { email: 'pakeropasko@gmail.com' },
  });
  if (!user) throw new Error('User not found');

  const subData = await getUserSubscriptionAndAllowance(user.id);
  console.log('AUTH ME SUB DATA:', JSON.stringify(subData, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
