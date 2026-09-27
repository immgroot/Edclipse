import { prisma } from "../src/lib/db";
import { createAuditLog } from "../src/lib/auth-server";

async function main() {
  console.log("Starting safe reconciliation of duplicate pending subscription orders...");

  const pendingOrders = await prisma.payment.findMany({
    where: {
      purpose: "SUBSCRIPTION_PURCHASE",
      status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
    },
    orderBy: { createdAt: "asc" },
  });

  console.log(`Found ${pendingOrders.length} total pending subscription orders.`);

  // Group by userId and offerId
  const groups: Record<string, typeof pendingOrders> = {};
  for (const o of pendingOrders) {
    if (!o.userId || !o.offerId) continue;
    const key = `${o.userId}__${o.offerId}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(o);
  }

  let cancelledCount = 0;

  for (const [key, list] of Object.entries(groups)) {
    if (list.length > 1) {
      const canonical = list[0]; // Oldest order remains canonical
      const duplicates = list.slice(1);

      console.log(`\nReconciling group ${key}:`);
      console.log(`  -> Canonical Order: ${canonical.orderNumber} (Created: ${canonical.createdAt.toISOString()})`);

      for (const dup of duplicates) {
        console.log(`  -> Cancelling duplicate: ${dup.orderNumber} (Created: ${dup.createdAt.toISOString()})`);

        await prisma.payment.update({
          where: { id: dup.id },
          data: {
            status: "CANCELLED",
            notes: `${dup.notes || ""} | Auto-cancelled duplicate order; superseded by canonical active pending order ${canonical.orderNumber}`.trim(),
          },
        });

        await createAuditLog({
          action: "SUBSCRIPTION_ORDER_CANCELLED_DUPLICATE",
          userId: dup.userId || undefined,
          metadata: JSON.stringify({
            cancelledOrderId: dup.id,
            cancelledOrderNumber: dup.orderNumber,
            canonicalOrderNumber: canonical.orderNumber,
            offerId: dup.offerId,
            amountMinor: dup.amountMinor,
          }),
        });

        cancelledCount++;
      }
    }
  }

  console.log(`\nReconciliation complete. Successfully transitioned ${cancelledCount} duplicate orders to CANCELLED.`);
  console.log("All records and audit trails preserved.");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
