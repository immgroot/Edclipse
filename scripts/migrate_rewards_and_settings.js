const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  console.log("--- MIGRATING REWARDS AND LOYALTY SETTINGS ---");

  // 1. Initialize default LoyaltySetting
  const setting = await prisma.loyaltySetting.upsert({
    where: { id: "default" },
    update: {
      referralProgramEnabled: true,
      pointsPerQualifiedReferral: 50,
      referralQualificationRule: "SUBSCRIPTION_PURCHASE",
    },
    create: {
      id: "default",
      referralProgramEnabled: true,
      pointsPerQualifiedReferral: 50,
      referralQualificationRule: "SUBSCRIPTION_PURCHASE",
    },
  });
  console.log("LoyaltySetting configured:", setting);

  // 2. Archive any "Bonus Course Selection" reward
  const bonusCourseRewards = await prisma.reward.findMany({
    where: {
      OR: [
        { name: { contains: "Bonus Course", mode: "insensitive" } },
        { rewardType: "BONUS_COURSE_ALLOWANCE" },
      ],
    },
  });

  for (const r of bonusCourseRewards) {
    await prisma.reward.update({
      where: { id: r.id },
      data: { status: "ARCHIVED" },
    });
    console.log(`Archived reward ${r.name} (${r.id})`);
  }

  // 3. Update or create "Free 45-Day Subscription"
  const existingSubReward = await prisma.reward.findFirst({
    where: {
      OR: [
        { name: { contains: "Subscription", mode: "insensitive" } },
        { rewardType: "FREE_SUBSCRIPTION" },
      ],
    },
  });

  if (existingSubReward) {
    const updated = await prisma.reward.update({
      where: { id: existingSubReward.id },
      data: {
        name: "Free 45-Day Subscription",
        description: "Redeem your loyalty points for a complimentary 45-day Edclipse membership.",
        costPoints: 250,
        rewardType: "FREE_SUBSCRIPTION",
        fulfillmentType: "AUTOMATIC",
        durationDays: 45,
        courseAllowance: 3,
        status: "ACTIVE",
        badge: "POPULAR",
        displayOrder: 1,
      },
    });
    console.log("Updated default Free Subscription reward:", updated);
  } else {
    const created = await prisma.reward.create({
      data: {
        name: "Free 45-Day Subscription",
        description: "Redeem your loyalty points for a complimentary 45-day Edclipse membership.",
        costPoints: 250,
        rewardType: "FREE_SUBSCRIPTION",
        fulfillmentType: "AUTOMATIC",
        durationDays: 45,
        courseAllowance: 3,
        status: "ACTIVE",
        badge: "POPULAR",
        displayOrder: 1,
      },
    });
    console.log("Created default Free Subscription reward:", created);
  }

  const allActive = await prisma.reward.findMany({ where: { status: "ACTIVE" } });
  console.log("Active Rewards in Catalog:", allActive);

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error("Migration error:", e);
  await prisma.$disconnect();
  process.exit(1);
});
