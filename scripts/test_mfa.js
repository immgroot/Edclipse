const fs = require("fs");
const ts = require("typescript");

require.extensions[".ts"] = function(module, filename) {
  const content = fs.readFileSync(filename, "utf8");
  const result = ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  module._compile(result.outputText, filename);
};

const { generateMfaSecret, verifyTotpToken, base32Encode, base32Decode, getMfaOtpAuthUrl } = require('../src/lib/mfa');

const secret = "ZJXRSO347UBUSXWSREBG2PI3TGNCWAZR";
console.log("Secret length:", secret.length);

const decoded = base32Decode(secret);
console.log("Decoded buffer length:", decoded.length);
console.log("Re-encoded:", base32Encode(decoded));

// Let's test standard TOTP with known test vectors or check what code is generated
const crypto = require('crypto');

function computeTotp(secret, counter) {
  const key = base32Decode(secret);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(counter));

  const hmac = crypto.createHmac("sha1", key);
  hmac.update(counterBuffer);
  const digest = hmac.digest();

  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  const otp = (binary % 1000000).toString().padStart(6, "0");
  return otp;
}

const currentCounter = Math.floor(Date.now() / 1000 / 30);
console.log("Current counter:", currentCounter);
const currentCode = computeTotp(secret, currentCounter);
console.log("Current code computed:", currentCode);

console.log("Verify current code:", verifyTotpToken(secret, currentCode));
console.log("Verify with whitespace:", verifyTotpToken(secret, `  ${currentCode}  `));
