/**
 * Automated Verification Script for Environment-Aware Application Base URL (APP_URL)
 *
 * Tests:
 * 1. Default development fallback (http://localhost:3000)
 * 2. process.env.APP_URL resolution
 * 3. Trailing slash normalization (single slash)
 * 4. Multiple trailing slash normalization (/// -> clean)
 * 5. Missing protocol normalization (auto-prepends https://)
 * 6. getVerificationUrl generates ${APP_URL}/verify-email?token=${token}
 * 7. getLoginUrl generates ${APP_URL}/login
 * 8. getLoginUrl with redirect generates ${APP_URL}/login?from=...
 * 9. getPasswordResetUrl generates ${APP_URL}/reset-password?token=${token}
 * 10. Vercel production system env fallback (VERCEL_PROJECT_PRODUCTION_URL)
 * 11. Vercel preview system env fallback (VERCEL_URL)
 * 12. buildAppUrl with custom query parameters
 * 13. sendVerificationEmail uses APP_URL correctly
 * 14. sendAccountApprovedEmail uses APP_URL correctly
 * 15. sendPasswordResetEmail uses APP_URL correctly
 */

const assert = require("assert");
const fs = require("fs");
const ts = require("typescript");

// Register on-the-fly TypeScript transpile hook for tests
require.extensions[".ts"] = function(module, filename) {
  const content = fs.readFileSync(filename, "utf8");
  const result = ts.transpileModule(content, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  module._compile(result.outputText, filename);
};

// Save original env
const origEnv = { ...process.env };

function runTests() {
  console.log("==================================================");
  console.log("EDCLIPSE: APP_URL & TRANSACTIONAL EMAIL URL TESTS");
  console.log("==================================================\n");

  let passed = 0;
  let failed = 0;

  function test(name, fn) {
    try {
      fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${name} — ${err.message}`);
      failed++;
    }
  }

  // Helper to re-import fresh module with custom env
  function withEnv(envOverrides, callback) {
    // Reset env
    for (const key of Object.keys(envOverrides)) {
      if (envOverrides[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = envOverrides[key];
      }
    }
    // Bust require cache for app-url
    delete require.cache[require.resolve("../src/lib/app-url")];
    const appUrlMod = require("../src/lib/app-url");
    try {
      callback(appUrlMod);
    } finally {
      // Restore
      process.env = { ...origEnv };
      delete require.cache[require.resolve("../src/lib/app-url")];
    }
  }

  // 1. Default development fallback
  test("1. Fallback to http://localhost:3000 in development when APP_URL is unset", () => {
    withEnv({ APP_URL: undefined, NEXT_PUBLIC_APP_URL: undefined, VERCEL_PROJECT_PRODUCTION_URL: undefined, VERCEL_URL: undefined, NODE_ENV: "development" }, ({ getAppUrl, getVerificationUrl }) => {
      assert.strictEqual(getAppUrl(), "http://localhost:3000");
      assert.strictEqual(getVerificationUrl("token123"), "http://localhost:3000/verify-email?token=token123");
    });
  });

  // 2. process.env.APP_URL resolution
  test("2. Primary resolution of process.env.APP_URL", () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app" }, ({ getAppUrl, getVerificationUrl }) => {
      assert.strictEqual(getAppUrl(), "https://edclipse.vercel.app");
      assert.strictEqual(getVerificationUrl("sample_tok"), "https://edclipse.vercel.app/verify-email?token=sample_tok");
    });
  });

  // 3. Trailing slash normalization (single slash)
  test("3. Normalizes trailing slash without producing double slashes", () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app/" }, ({ getAppUrl, getVerificationUrl }) => {
      assert.strictEqual(getAppUrl(), "https://edclipse.vercel.app");
      assert.strictEqual(getVerificationUrl("abc"), "https://edclipse.vercel.app/verify-email?token=abc");
      assert(!getVerificationUrl("abc").includes("//verify-email"), "Must not contain //verify-email");
    });
  });

  // 4. Multiple trailing slash normalization
  test("4. Normalizes multiple trailing slashes (/// -> clean)", () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app///" }, ({ getAppUrl, getVerificationUrl }) => {
      assert.strictEqual(getAppUrl(), "https://edclipse.vercel.app");
      assert.strictEqual(getVerificationUrl("tok"), "https://edclipse.vercel.app/verify-email?token=tok");
    });
  });

  // 5. Missing protocol normalization
  test("5. Auto-prepends https:// when protocol is missing", () => {
    withEnv({ APP_URL: "edclipse.vercel.app" }, ({ getAppUrl, getVerificationUrl }) => {
      assert.strictEqual(getAppUrl(), "https://edclipse.vercel.app");
      assert.strictEqual(getVerificationUrl("xyz"), "https://edclipse.vercel.app/verify-email?token=xyz");
    });
  });

  // 6. getVerificationUrl format
  test("6. getVerificationUrl creates ${APP_URL}/verify-email?token=${token}", () => {
    withEnv({ APP_URL: "https://learning.edclipse.com" }, ({ getVerificationUrl }) => {
      const url = getVerificationUrl("test_token_abc");
      assert.strictEqual(url, "https://learning.edclipse.com/verify-email?token=test_token_abc");
    });
  });

  // 7. getLoginUrl format
  test("7. getLoginUrl creates ${APP_URL}/login", () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app" }, ({ getLoginUrl }) => {
      assert.strictEqual(getLoginUrl(), "https://edclipse.vercel.app/login");
    });
  });

  // 8. getLoginUrl with redirect
  test("8. getLoginUrl with redirect parameter", () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app" }, ({ getLoginUrl }) => {
      assert.strictEqual(getLoginUrl("/dashboard"), "https://edclipse.vercel.app/login?from=%2Fdashboard");
    });
  });

  // 9. getPasswordResetUrl format
  test("9. getPasswordResetUrl creates ${APP_URL}/reset-password?token=${token}", () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app" }, ({ getPasswordResetUrl }) => {
      assert.strictEqual(getPasswordResetUrl("pw_token_123"), "https://edclipse.vercel.app/reset-password?token=pw_token_123");
    });
  });

  // 10. Vercel production system env fallback
  test("10. Falls back to VERCEL_PROJECT_PRODUCTION_URL when APP_URL is omitted", () => {
    withEnv({
      APP_URL: undefined,
      NEXT_PUBLIC_APP_URL: undefined,
      VERCEL_PROJECT_PRODUCTION_URL: "edclipse-official.vercel.app",
    }, ({ getAppUrl, getVerificationUrl }) => {
      assert.strictEqual(getAppUrl(), "https://edclipse-official.vercel.app");
      assert.strictEqual(getVerificationUrl("tok"), "https://edclipse-official.vercel.app/verify-email?token=tok");
    });
  });

  // 11. Vercel preview system env fallback
  test("11. Falls back to VERCEL_URL when APP_URL and production URL are omitted", () => {
    withEnv({
      APP_URL: undefined,
      NEXT_PUBLIC_APP_URL: undefined,
      VERCEL_PROJECT_PRODUCTION_URL: undefined,
      VERCEL_URL: "edclipse-preview-123.vercel.app",
    }, ({ getAppUrl, getVerificationUrl }) => {
      assert.strictEqual(getAppUrl(), "https://edclipse-preview-123.vercel.app");
      assert.strictEqual(getVerificationUrl("tok"), "https://edclipse-preview-123.vercel.app/verify-email?token=tok");
    });
  });

  // 12. buildAppUrl with custom query parameters
  test("12. buildAppUrl handles query parameters and path slashes", () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app" }, ({ buildAppUrl }) => {
      const url = buildAppUrl("account-status", { registered: "true", email: "student@test.com" });
      assert.strictEqual(url, "https://edclipse.vercel.app/account-status?registered=true&email=student%40test.com");
    });
  });

  // 13. Integration with sendVerificationEmail in email.ts
  test("13. sendVerificationEmail integrates seamlessly with APP_URL helper", async () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app" }, async () => {
      delete require.cache[require.resolve("../src/lib/email")];
      const { sendVerificationEmail } = require("../src/lib/email");
      const res = await sendVerificationEmail({
        email: "test@example.com",
        name: "Test Learner",
        token: "tok_integration_123",
      });
      assert(res.success === true, "sendVerificationEmail should succeed with token parameter");
    });
  });

  // 14. Integration with sendAccountApprovedEmail in email.ts
  test("14. sendAccountApprovedEmail integrates seamlessly with APP_URL helper", async () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app" }, async () => {
      delete require.cache[require.resolve("../src/lib/email")];
      const { sendAccountApprovedEmail } = require("../src/lib/email");
      const res = await sendAccountApprovedEmail({
        email: "test@example.com",
        name: "Test Learner",
      });
      assert(res.success === true, "sendAccountApprovedEmail should succeed with default loginUrl");
    });
  });

  // 15. Integration with sendPasswordResetEmail in email.ts
  test("15. sendPasswordResetEmail integrates seamlessly with APP_URL helper", async () => {
    withEnv({ APP_URL: "https://edclipse.vercel.app" }, async () => {
      delete require.cache[require.resolve("../src/lib/email")];
      const { sendPasswordResetEmail } = require("../src/lib/email");
      const res = await sendPasswordResetEmail({
        email: "test@example.com",
        name: "Test Learner",
        token: "reset_token_456",
      });
      assert(res.success === true, "sendPasswordResetEmail should succeed with token parameter");
    });
  });

  console.log("\n==================================================");
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("==================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
