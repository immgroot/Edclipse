import { PrismaClient } from "@prisma/client";
import { signSessionToken } from "../src/lib/auth-server";

const prisma = new PrismaClient();

async function testAccountRoute(email: string) {
  console.log(`\n======================================================`);
  console.log(`Testing /account RSC and SSR for ${email}`);
  console.log(`======================================================`);

  const user = await prisma.user.findUnique({
    where: { email },
    include: { sessions: { where: { revokedAt: null } } },
  });

  if (!user) {
    console.error("User not found:", email);
    return;
  }

  // Create a session token
  const session = user.sessions[0];
  const token = await signSessionToken({
    userId: user.id,
    email: user.email,
    role: user.role as any,
    name: user.name,
    status: user.status as any,
    sessionVersion: user.sessionVersion,
    sessionId: null,
    sessionToken: null,
  });

  const cookieHeader = `private_lms_session=${token}`;

  // 1. Fetch SSR HTML
  console.log("Fetching SSR HTML: http://localhost:3009/account");
  const htmlRes = await fetch("http://localhost:3009/account", {
    headers: {
      Cookie: cookieHeader,
      Accept: "text/html,application/xhtml+xml",
    },
  });
  console.log(`HTML Status: ${htmlRes.status}`);
  const htmlText = await htmlRes.text();
  console.log(`HTML length: ${htmlText.length}`);
  if (htmlText.includes("Application error")) {
    console.error(">>> SSR rendered 'Application error'!");
  }

  // 2. Fetch Next.js RSC payload (which is what Next/Link requests during client navigation!)
  console.log("Fetching RSC payload: http://localhost:3009/account with RSC: 1");
  const rscRes = await fetch("http://localhost:3009/account", {
    headers: {
      Cookie: cookieHeader,
      RSC: "1",
      "Next-Router-State-Tree": "%5B%22%22%2C%7B%22children%22%3A%5B%22account%22%2C%7B%22children%22%3A%5B%22__PAGE__%22%2C%7B%7D%5D%7D%5D%7D%2Cnull%2Cnull%2Ctrue%5D",
    },
  });
  console.log(`RSC Status: ${rscRes.status}`);
  const rscText = await rscRes.text();
  console.log(`RSC length: ${rscText.length}`);
  if (rscText.includes("digest") || rscText.includes("Error") || rscRes.status >= 400) {
    console.log("RSC response snippet:", rscText.substring(0, 500));
  } else {
    console.log("RSC response successfully generated without server-side throw.");
  }

  // 3. Test API endpoints called on account page
  console.log("Testing API endpoints called by /account:");
  for (const endpoint of ["/api/auth/me", "/api/courses", "/api/wallet", "/api/loyalty", "/api/auth/sessions", "/api/settings"]) {
    const apiRes = await fetch(`http://localhost:3009${endpoint}`, {
      headers: { Cookie: cookieHeader },
    });
    console.log(`  ${endpoint} -> status ${apiRes.status}`);
    if (!apiRes.ok) {
      console.log(`    Response text: ${(await apiRes.text()).substring(0, 200)}`);
    } else {
      const data = await apiRes.json();
      console.log(`    OK: keys=${Object.keys(data)}`);
    }
  }
}

async function main() {
  await testAccountRoute("edclipseadmin@gmail.com");
  await testAccountRoute("pakeropasko@gmail.com");
}

main().finally(async () => {
  await prisma.$disconnect();
});
