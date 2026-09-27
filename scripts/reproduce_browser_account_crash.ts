import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { signSessionToken } from "../src/lib/auth-server";

const prisma = new PrismaClient();

async function createTokenForUser(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { sessions: { where: { revokedAt: null } } },
  });
  if (!user) throw new Error("User not found: " + email);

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

  return token;
}

async function testInBrowser(email: string, port = 3009) {
  console.log(`\n======================================================`);
  console.log(`STARTING BROWSER TEST FOR: ${email}`);
  console.log(`======================================================`);

  const token = await createTokenForUser(email);

  const userDataDir = path.join(process.cwd(), ".chrome_debug_profile");
  if (fs.existsSync(userDataDir)) {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }

  // Launch headless Chrome
  const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const chromeProcess = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9222",
    `--user-data-dir=${userDataDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ]);

  // Wait 1.5s for Chrome to start
  await new Promise((r) => setTimeout(r, 1500));

  try {
    // Get CDP endpoints
    const versionRes = await fetch("http://127.0.0.1:9222/json/version");
    const versionData = await versionRes.json();
    console.log("Connected to Chrome:", versionData.Browser);

    const listRes = await fetch("http://127.0.0.1:9222/json/list");
    const targets = await listRes.json();
    const pageTarget = targets.find((t: any) => t.type === "page") || targets[0];
    const wsUrl = pageTarget.webSocketDebuggerUrl;

    const ws = new WebSocket(wsUrl);
    await new Promise((resolve) => ws.addEventListener("open", resolve));

    let msgId = 1;
    const callbacks = new Map<number, (res: any) => void>();

    function sendCommand(method: string, params: any = {}) {
      return new Promise<any>((resolve) => {
        const id = msgId++;
        callbacks.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    const consoleLogs: any[] = [];
    const runtimeExceptions: any[] = [];

    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data.toString());
      if (msg.id && callbacks.has(msg.id)) {
        callbacks.get(msg.id)!(msg);
        callbacks.delete(msg.id);
      }

      if (msg.method === "Runtime.exceptionThrown") {
        console.error("\n[CDP Runtime.exceptionThrown]:", JSON.stringify(msg.params, null, 2));
        runtimeExceptions.push(msg.params);
      }

      if (msg.method === "Runtime.consoleAPICalled") {
        const type = msg.params.type;
        const text = msg.params.args.map((a: any) => a.value || a.description || JSON.stringify(a)).join(" ");
        consoleLogs.push({ type, text });
        if (type === "error" || type === "assert") {
          console.error(`[Browser Console ${type.toUpperCase()}]:`, text);
        } else {
          console.log(`[Browser Console ${type}]:`, text);
        }
      }

      if (msg.method === "Log.entryAdded") {
        console.log(`[Browser Log ${msg.params.entry.level}]:`, msg.params.entry.text);
      }

      if (msg.method === "Network.responseReceived") {
        const { url, status, statusText } = msg.params.response;
        if (url.includes("/api/")) {
          console.log(`[Network API Response] ${url} -> ${status} ${statusText}`);
        }
      }
    });

    await sendCommand("Page.enable");
    await sendCommand("Runtime.enable");
    await sendCommand("Log.enable");
    await sendCommand("Network.enable");

    // Set cookie
    await sendCommand("Network.setCookie", {
      name: "private_lms_session",
      value: token,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      secure: false,
    });

    console.log("Navigating to http://localhost:3009/ ...");
    await sendCommand("Page.navigate", { url: `http://localhost:${port}/` });

    // Wait for page to load
    await new Promise((r) => setTimeout(r, 2000));

    // Now click the Account link
    console.log("Clicking 'Account' link via document.querySelector('a[href=\"/account\"]').click() ...");
    const evalRes = await sendCommand("Runtime.evaluate", {
      expression: `
        (() => {
          const links = Array.from(document.querySelectorAll('a[href="/account"]'));
          if (links.length === 0) return "No account link found on page!";
          // Find the navbar link
          const navLink = links.find(l => l.textContent.includes("Account")) || links[0];
          navLink.click();
          return "Clicked account link: " + navLink.textContent.trim();
        })()
      `,
    });
    console.log("Click evaluation result:", evalRes.result?.result?.value);

    // Wait 3 seconds for navigation and rendering
    await new Promise((r) => setTimeout(r, 3000));

    // Evaluate fetch directly in Chrome context
    const directFetchRes = await sendCommand("Runtime.evaluate", {
      expression: `
        (async () => {
          try {
            const res = await fetch("/api/auth/me");
            const data = await res.json();
            return { status: res.status, ok: res.ok, data };
          } catch (e) {
            return { error: e.message, stack: e.stack };
          }
        })()
      `,
      awaitPromise: true,
      returnByValue: true,
    });
    console.log("Direct in-browser fetch result:", JSON.stringify(directFetchRes.result?.result?.value, null, 2));

    const spansRes = await sendCommand("Runtime.evaluate", {
      expression: "Array.from(document.querySelectorAll('span, p')).map(el => el.innerText).filter(t => t.includes('Membership') || t.includes('Days') || t.includes('Lifetime') || t.includes('Student') || t.includes('Administrator') || t.includes('pakero'))",
      returnByValue: true,
    });
    console.log("Matching text nodes:", spansRes.result?.result?.value);

    const bodyTextRes = await sendCommand("Runtime.evaluate", {
      expression: "document.body.innerText.substring(0, 500)",
    });
    console.log("\nPage text snippet after navigation:\n", bodyTextRes.result?.result?.value);

    if (runtimeExceptions.length > 0) {
      console.error(`\n>>> CAUGHT ${runtimeExceptions.length} RUNTIME EXCEPTION(S) FOR ${email}!`);
      for (const exc of runtimeExceptions) {
        console.error("Exception details:", exc.exceptionDetails);
      }
    } else {
      console.log(`\nNo runtime exceptions thrown for ${email}.`);
    }

    ws.close();
  } finally {
    chromeProcess.kill();
    if (fs.existsSync(userDataDir)) {
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    }
  }
}

async function main() {
  await testInBrowser("edclipseadmin@gmail.com");
  await testInBrowser("pakeropasko@gmail.com");
}

main().finally(async () => {
  await prisma.$disconnect();
});
