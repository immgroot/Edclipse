import { prisma } from "../src/lib/db";

async function main() {
  const pendingOrders = await prisma.payment.findMany({
    where: {
      status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
    },
    select: {
      id: true,
      userId: true,
      orderNumber: true,
      offerId: true,
      amountMinor: true,
      status: true,
      purpose: true,
      notes: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });

  console.log("Total pending orders in database:", pendingOrders.length);
  console.log(JSON.stringify(pendingOrders, null, 2));

  // Check grouped by userId and offerId
  const userOfferGroups: Record<string, typeof pendingOrders> = {};
  for (const o of pendingOrders) {
    const key = `${o.userId}__${o.offerId || o.purpose}`;
    if (!userOfferGroups[key]) userOfferGroups[key] = [];
    userOfferGroups[key].push(o);
  }

  for (const [key, list] of Object.entries(userOfferGroups)) {
    if (list.length > 1) {
      console.log(`Duplicate group found for ${key}:`, list.length, "orders");
      list.forEach((ord, idx) => {
        console.log(`  [${idx}] Order: ${ord.orderNumber}, ID: ${ord.id}, Created: ${ord.createdAt.toISOString()}`);
      });
    }
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
