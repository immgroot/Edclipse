/**
 * EDCLIPSE — PRODUCTION-SAFE DATA BACKFILL: Wallet Eras & Support Read Tracking
 *
 * Run via: npx tsx scripts/backfill_wallet_eras_and_read_tracking.ts
 */

import { prisma } from "../src/lib/db";

async function runBackfill() {
  console.log("================================================================================");
  console.log("EDCLIPSE DATA BACKFILL: WALLET ERAS & SUPPORT READ CURSORS");
  console.log("================================================================================\n");

  try {
    // 1. Backfill Wallet Eras for Users without an Active Era
    console.log("Step 1: Identifying users without an active WalletEra...");
    const usersWithoutEra = await prisma.user.findMany({
      where: {
        walletEras: { none: {} },
      },
      select: {
        id: true,
        pricingRegion: true,
        walletCurrency: true,
        createdAt: true,
      },
    });

    console.log(`Found ${usersWithoutEra.length} users requiring initial Era 1 creation.`);

    let erasCreated = 0;
    for (const u of usersWithoutEra) {
      const region = u.pricingRegion || "GLOBAL";
      const currency =
        u.walletCurrency || (region === "PK" ? "PKR" : region === "IN" ? "INR" : "USD");

      const era = await prisma.walletEra.create({
        data: {
          userId: u.id,
          eraNumber: 1,
          region,
          currency,
          openedAt: u.createdAt,
          closedAt: null,
          closingBalanceMinor: 0,
          reason: "Initial account regional wallet era backfill",
        },
      });

      // Check whether user had any historical region changes
      const hasRegionChangeHistory = await prisma.auditLog.findFirst({
        where: { userId: u.id, action: { in: ["PRICING_REGION_UPDATED", "REGION_CHANGED"] } },
      }) || await prisma.accountAction.findFirst({
        where: { userId: u.id, action: { in: ["PRICING_REGION_UPDATED", "REGION_CHANGED"] } },
      });

      if (!hasRegionChangeHistory) {
        // Link unlinked transactions ONLY when currency matches era truthfully
        await prisma.walletTransaction.updateMany({
          where: {
            userId: u.id,
            walletEraId: null,
            currency: { equals: currency, mode: "insensitive" },
          },
          data: { walletEraId: era.id },
        });

        // Link unlinked payments ONLY when currency matches era truthfully
        await prisma.payment.updateMany({
          where: {
            userId: u.id,
            walletEraId: null,
            currency: { equals: currency, mode: "insensitive" },
            OR: [
              { pricingRegion: null },
              { pricingRegion: { equals: region, mode: "insensitive" } },
            ],
          },
          data: { walletEraId: era.id },
        });
      } else {
        console.log(`User ${u.id} has historical region changes. Leaving pre-era records unclassified.`);
      }

      erasCreated++;
    }
    console.log(`✓ Created ${erasCreated} initial WalletEra records.`);

    // 2. Backfill Support Read Cursors
    console.log("\nStep 2: Backfilling SupportConversation read cursors...");
    const unreadConvs = await prisma.supportConversation.findMany({
      where: {
        OR: [{ lastStudentReadAt: null }, { lastStaffReadAt: null }],
      },
      select: { id: true, createdAt: true, updatedAt: true, status: true },
    });

    console.log(`Found ${unreadConvs.length} conversations needing cursor initialization.`);

    for (const c of unreadConvs) {
      await prisma.supportConversation.update({
        where: { id: c.id },
        data: {
          lastStudentReadAt: c.updatedAt || c.createdAt,
          lastStaffReadAt: c.updatedAt || c.createdAt,
        },
      });
    }
    console.log(`✓ Updated ${unreadConvs.length} support conversation read cursors.`);

    console.log("\n================================================================================");
    console.log("BACKFILL COMPLETED SUCCESSFULLY");
    console.log("================================================================================");
  } catch (err) {
    console.error("Backfill failed:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Only run if executed directly
if (require.main === module) {
  runBackfill();
}
