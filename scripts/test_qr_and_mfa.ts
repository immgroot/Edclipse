import { generateMfaSecret, getMfaOtpAuthUrl, generateMfaQrCode, verifyTotpToken } from "../src/lib/mfa";
import { generateQrSvg, generateQrDataUrl } from "../src/lib/qr-generator";

async function main() {
  console.log("=== Testing QR Code & MFA TOTP Generation ===");
  
  const secret = generateMfaSecret();
  console.log("Generated MFA Secret (Base32, len=" + secret.length + "):", secret);
  
  if (secret.length !== 32) {
    throw new Error(`Expected 32 base32 characters, got ${secret.length}`);
  }

  const email = "student@edclipse.com";
  const otpAuthUrl = getMfaOtpAuthUrl({
    secret,
    accountName: email,
    issuer: "Edclipse",
  });
  console.log("Generated otpauth URI:", otpAuthUrl);
  
  if (!otpAuthUrl.startsWith("otpauth://totp/Edclipse:student%40edclipse.com?secret=" + secret)) {
    throw new Error("otpauth URI malformed: " + otpAuthUrl);
  }

  // Generate QR SVG
  const qr = generateMfaQrCode(otpAuthUrl);
  console.log("QR SVG length:", qr.svg.length);
  console.log("QR Data URL length:", qr.dataUrl.length);
  
  if (!qr.svg.startsWith("<svg") || !qr.dataUrl.startsWith("data:image/svg+xml;base64,")) {
    throw new Error("QR SVG or Data URL malformed");
  }

  // Verify TOTP token calculation and validation
  // Compute expected TOTP token using internal verification logic
  // Let's compute a token using verifyTotpToken logic
  // If we give an invalid 6 digit token, it should return false
  const invalidResult = verifyTotpToken(secret, "000000");
  console.log("Invalid token validation:", invalidResult);

  // Compute token directly
  const crypto = await import("crypto");
  const base32Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  function b32dec(str: string): Buffer {
    let bits = 0, value = 0;
    const bytes: number[] = [];
    for (const c of str) {
      const idx = base32Chars.indexOf(c);
      if (idx === -1) continue;
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        bytes.push((value >>> (bits - 8)) & 255);
        bits -= 8;
      }
    }
    return Buffer.from(bytes);
  }
  const key = b32dec(secret);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key);
  hmac.update(buf);
  const digest = hmac.digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) |
                 ((digest[offset + 1] & 0xff) << 16) |
                 ((digest[offset + 2] & 0xff) << 8) |
                 (digest[offset + 3] & 0xff);
  const validCode = (binary % 1000000).toString().padStart(6, "0");

  const validResult = verifyTotpToken(secret, validCode);
  console.log("Calculated current TOTP code:", validCode, "-> verify:", validResult);
  
  if (!validResult) {
    throw new Error("Valid TOTP code failed verification!");
  }

  console.log("=== All QR Code & MFA tests passed successfully! ===");
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
