const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
async function main() {
  const rewards = await p.reward.findMany();
  console.log("Existing Rewards:", rewards);
  await p.$disconnect();
}
main();
