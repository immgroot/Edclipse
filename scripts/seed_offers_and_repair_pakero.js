const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

function generateReferralCode(name, id) {
  const prefix = (name || 'ED').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  const suffix = (id || Math.random().toString(36).substring(2, 6)).slice(-4).toUpperCase();
  return `${prefix}-${suffix}`;
}

async function main() {
  console.log('--- 1. Seeding / Upserting Initial Offers ---');
  let welcomeOffer = await prisma.offer.findFirst({
    where: { name: 'Welcome Offer' },
  });

  if (!welcomeOffer) {
    welcomeOffer = await prisma.offer.create({
      data: {
        name: 'Welcome Offer',
        studentDescription: '45 days full access with 5 course selections included with your welcome membership.',
        internalDescription: 'Initial welcome offer for new students on registration',
        badge: 'WELCOME OFFER',
        status: 'ACTIVE',
        durationDays: 45,
        baseAllowance: 5,
        bonusAllowance: 0,
        priceMinor: 0,
        currency: 'USD',
        bonusLoyaltyPoints: 50,
        eligibility: 'FIRST_SUBSCRIPTION_ONLY',
        perUserLimit: 1,
      },
    });
    console.log('Created Welcome Offer:', welcomeOffer.id);
  } else {
    welcomeOffer = await prisma.offer.update({
      where: { id: welcomeOffer.id },
      data: {
        status: 'ACTIVE',
        durationDays: 45,
        baseAllowance: 5,
        bonusAllowance: 0,
        priceMinor: 0,
        bonusLoyaltyPoints: 50,
        eligibility: 'FIRST_SUBSCRIPTION_ONLY',
      },
    });
    console.log('Updated Welcome Offer:', welcomeOffer.id);
  }

  let standardOffer = await prisma.offer.findFirst({
    where: { name: 'Standard Membership' },
  });

  if (!standardOffer) {
    standardOffer = await prisma.offer.create({
      data: {
        name: 'Standard Membership',
        studentDescription: '45 days full access with 3 course selections included.',
        internalDescription: 'Standard renewal membership for returning students',
        badge: 'POPULAR',
        status: 'ACTIVE',
        durationDays: 45,
        baseAllowance: 3,
        bonusAllowance: 0,
        priceMinor: 1900, // $19.00
        currency: 'USD',
        bonusLoyaltyPoints: 20,
        eligibility: 'RETURNING_SUBSCRIBERS',
        perUserLimit: 1,
      },
    });
    console.log('Created Standard Membership Offer:', standardOffer.id);
  } else {
    console.log('Standard Membership Offer exists:', standardOffer.id);
  }

  console.log('\n--- 2. Seeding Initial Rewards ---');
  const rewardSubs = await prisma.reward.findFirst({
    where: { name: 'Free 45-Day Subscription Extension' },
  });
  if (!rewardSubs) {
    await prisma.reward.create({
      data: {
        name: 'Free 45-Day Subscription Extension',
        description: 'Redeem 100 points for a complimentary 45-day membership period with 3 course slots.',
        badge: 'POPULAR',
        costPoints: 100,
        rewardType: 'FREE_SUBSCRIPTION',
        value: 45,
        status: 'ACTIVE',
      },
    });
    console.log('Created Free Subscription Reward');
  }

  const rewardBonusCourse = await prisma.reward.findFirst({
    where: { name: 'Bonus Course Selection' },
  });
  if (!rewardBonusCourse) {
    await prisma.reward.create({
      data: {
        name: 'Bonus Course Selection',
        description: 'Add 1 bonus course selection to your active subscription.',
        badge: 'EXTRA COURSE',
        costPoints: 40,
        rewardType: 'BONUS_COURSE_ALLOWANCE',
        value: 1,
        status: 'ACTIVE',
      },
    });
    console.log('Created Bonus Course Reward');
  }

  console.log('\n--- 3. Backfilling Referral Codes for existing users ---');
  const allUsers = await prisma.user.findMany();
  for (const u of allUsers) {
    if (!u.referralCode) {
      const code = generateReferralCode(u.name, u.id);
      await prisma.user.update({
        where: { id: u.id },
        data: { referralCode: code },
      });
      console.log(`Set referral code ${code} for user ${u.email || u.name}`);
    }
  }

  console.log('\n--- 4. Repairing Pakero Subscription & Enrollment ---');
  const pakero = await prisma.user.findFirst({
    where: {
      OR: [
        { email: { contains: 'pakero' } },
        { name: { contains: 'pakero' } },
      ],
    },
    include: {
      enrollments: true,
      subscriptionPeriods: true,
    },
  });

  if (!pakero) {
    console.log('User pakero not found!');
    return;
  }

  console.log('Found pakero:', pakero.id, pakero.email);

  // Check or create active SubscriptionPeriod for pakero
  let subPeriod = pakero.subscriptionPeriods.find(s => s.status === 'ACTIVE');
  const subExpiresAt = pakero.membershipExpiresAt || new Date('2026-11-09T23:59:59.999Z');
  const subStartedAt = pakero.membershipStartedAt || new Date('2026-09-25T18:28:37.194Z');

  if (!subPeriod) {
    subPeriod = await prisma.subscriptionPeriod.create({
      data: {
        userId: pakero.id,
        offerId: welcomeOffer.id,
        status: 'ACTIVE',
        startedAt: subStartedAt,
        expiresAt: subExpiresAt,
        offerNameSnapshot: welcomeOffer.name,
        durationDaysSnapshot: welcomeOffer.durationDays,
        baseAllowanceSnapshot: welcomeOffer.baseAllowance,
        bonusAllowanceSnapshot: welcomeOffer.bonusAllowance,
        totalAllowanceSnapshot: welcomeOffer.baseAllowance + welcomeOffer.bonusAllowance,
        priceSnapshot: welcomeOffer.priceMinor,
        currencySnapshot: welcomeOffer.currency,
        source: 'WELCOME_BONUS',
        notes: 'Initial welcome membership subscription period',
      },
    });
    console.log('Created SubscriptionPeriod for pakero:', subPeriod.id);
  } else {
    console.log('Pakero already has active SubscriptionPeriod:', subPeriod.id);
  }

  // Repair pakero's enrollment: consumesFreeSlot = true, enrollmentType = 'FREE_ALLOWANCE',
  // subscriptionPeriodId = subPeriod.id, expiresAt = subPeriod.expiresAt
  for (const enr of pakero.enrollments) {
    const updated = await prisma.enrollment.update({
      where: { id: enr.id },
      data: {
        consumesFreeSlot: true,
        enrollmentType: 'FREE_ALLOWANCE',
        subscriptionPeriodId: subPeriod.id,
        expiresAt: subExpiresAt,
        notes: 'Welcome allowance course 1 of 5',
      },
    });
    console.log('Repaired enrollment for pakero:', {
      id: updated.id,
      consumesFreeSlot: updated.consumesFreeSlot,
      enrollmentType: updated.enrollmentType,
      expiresAt: updated.expiresAt,
      subscriptionPeriodId: updated.subscriptionPeriodId,
    });
  }

  // Ensure pakero has welcome loyalty points if zero
  if (pakero.loyaltyPoints === 0) {
    await prisma.user.update({
      where: { id: pakero.id },
      data: { loyaltyPoints: 50 },
    });
    await prisma.loyaltyTransaction.create({
      data: {
        userId: pakero.id,
        pointsDelta: 50,
        type: 'PROMOTION_BONUS',
        source: 'WELCOME_BONUS',
        reference: welcomeOffer.id,
        description: 'Welcome promotion bonus loyalty points',
      },
    });
    console.log('Granted 50 welcome loyalty points to pakero');
  }

  console.log('\n--- Done! ---');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
