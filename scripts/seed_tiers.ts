import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const tiersCount = await prisma.membershipTier.count();
  console.log('Current membership tiers count:', tiersCount);

  if (tiersCount === 0) {
    console.log('Seeding initial membership tiers...');

    await prisma.membershipTier.createMany({
      data: [
        {
          name: 'Standard Pass',
          slug: 'standard',
          description: 'Essential access for focused learners mastering specific technical tracks.',
          priceMinor: 599,
          currency: 'USD',
          durationDays: 30,
          courseAllowance: 3,
          isUnlimited: false,
          benefits: JSON.stringify([
            'Full access to 3 course selections',
            'Full HD video streaming with zero ads',
            'Interactive notes & course bookmarks',
            'Downloadable attachments & project resources',
            'Single-device session security',
          ]),
          displayOrder: 1,
          isActive: true,
          isFeatured: false,
          badgeText: 'STARTER',
        },
        {
          name: 'Pro Pass',
          slug: 'pro',
          description: 'Our most popular plan for committed practitioners expanding cross-domain skills.',
          priceMinor: 999,
          currency: 'USD',
          durationDays: 45,
          courseAllowance: 5,
          isUnlimited: false,
          benefits: JSON.stringify([
            'Full access to 5 course selections',
            'Full HD video streaming with zero ads',
            'Interactive notes & course bookmarks',
            'Downloadable attachments & project resources',
            'Two-device multi-session access',
            'Priority support response',
          ]),
          displayOrder: 2,
          isActive: true,
          isFeatured: true,
          badgeText: 'MOST POPULAR',
        },
        {
          name: 'Unlimited Pass',
          slug: 'unlimited',
          description: 'Complete unrestricted access to the entire Edclipse curriculum without limits.',
          priceMinor: 1999,
          currency: 'USD',
          durationDays: 90,
          courseAllowance: 0,
          isUnlimited: true,
          benefits: JSON.stringify([
            'Unrestricted access to ALL current and future courses',
            'Zero course allowance limits',
            'Full HD video streaming with zero ads',
            'Interactive notes & course bookmarks',
            'All downloadable attachments & project resources',
            'Two-device multi-session access',
            'VIP 24/7 dedicated support',
          ]),
          displayOrder: 3,
          isActive: true,
          isFeatured: false,
          badgeText: 'ALL-ACCESS',
        },
      ],
    });
    console.log('Tiers seeded successfully.');
  }

  const allTiers = await prisma.membershipTier.findMany({ orderBy: { displayOrder: 'asc' } });
  console.log('ALL TIERS:', JSON.stringify(allTiers, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
