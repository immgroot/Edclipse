const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

function getSigningKey() {
  const envPath = path.resolve(process.cwd(), ".env.production");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.production not found");
  }
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("BUNNY_STREAM_READ_ONLY_API_KEY=")) {
      let val = trimmed.slice("BUNNY_STREAM_READ_ONLY_API_KEY=".length).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      return val;
    }
  }
  throw new Error("BUNNY_STREAM_READ_ONLY_API_KEY not found in .env.production");
}

async function run() {
  const targetUrl = process.argv[2] || "https://edclipse.com/api/webhooks/bunny";
  console.log(`[BUNNY WEBHOOK SMOKE TEST] Target: ${targetUrl}`);

  const secret = getSigningKey();
  if (!secret) {
    console.error("FAIL: Could not load signing secret");
    process.exit(1);
  }

  let allPassed = true;

  // 1. Authentic HMAC Test with Isolated Fixture
  const fixturePayload = JSON.stringify({
    VideoLibraryId: 763761,
    VideoGuid: "00000000-0000-4000-8000-000000000001",
    Status: 1,
  });
  const validSignature = crypto.createHmac("sha256", secret).update(fixturePayload).digest("hex");

  const res1 = await fetch(targetUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-bunnystream-signature-version": "v1",
      "x-bunnystream-signature-algorithm": "hmac-sha256",
      "x-bunnystream-signature": validSignature,
    },
    body: fixturePayload,
  });

  const body1 = await res1.text();
  console.log(`1. Authentic HMAC Signature -> Status: ${res1.status}`);
  if (res1.status === 200) {
    console.log("   Authentic Webhook Accepted: OK (HTTP 200)");
  } else {
    allPassed = false;
    console.error("   FAIL:", body1);
  }

  // 2. Tampered Signature Rejection Test
  const tamperedSig = (validSignature[0] === "0" ? "1" : "0") + validSignature.slice(1);
  const res2 = await fetch(targetUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-bunnystream-signature-version": "v1",
      "x-bunnystream-signature-algorithm": "hmac-sha256",
      "x-bunnystream-signature": tamperedSig,
    },
    body: fixturePayload,
  });

  const body2 = await res2.text();
  console.log(`2. Tampered HMAC Signature -> Status: ${res2.status} (Expected: 401)`);
  if (res2.status === 401) {
    console.log("   Tampered Signature Rejected: OK (HTTP 401)");
  } else {
    allPassed = false;
    console.error("   FAIL:", body2);
  }

  // 3. Oversized Payload Rejection Test (>64 KB)
  const oversizePayload = JSON.stringify({
    VideoLibraryId: 763761,
    VideoGuid: "00000000-0000-4000-8000-000000000001",
    Status: 1,
    padding: "X".repeat(66000),
  });

  const res3 = await fetch(targetUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-bunnystream-signature-version": "v1",
      "x-bunnystream-signature-algorithm": "hmac-sha256",
      "x-bunnystream-signature": validSignature,
    },
    body: oversizePayload,
  });

  const body3 = await res3.text();
  console.log(`3. Oversized Payload (>64 KB) -> Status: ${res3.status} (Expected: 413)`);
  if (res3.status === 413) {
    console.log("   Oversized Payload Rejected: OK (HTTP 413)");
  } else {
    allPassed = false;
    console.error("   FAIL:", body3);
  }

  if (allPassed) {
    console.log("\n[VERDICT] ALL 3 BUNNY WEBHOOK SECURITY CHECKS PASSED (100% GREEN)");
  } else {
    console.error("\n[VERDICT] ONE OR MORE BUNNY WEBHOOK CHECKS FAILED");
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Test execution failed:", err.message);
  process.exit(1);
});
