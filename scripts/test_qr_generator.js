const { SimpleQrCode, generateQrSvg } = require('../src/lib/qr-generator.ts');

const otpUrl = "otpauth://totp/Edclipse%20Admin:admin@edclipse.internal?secret=JBSWY3DPEHPK3PXP&issuer=Edclipse%20Admin&algorithm=SHA1&digits=6&period=30";

try {
  const qr = SimpleQrCode.encode(otpUrl);
  const svg = qr.toSvg();
  console.log("QR Code Version:", qr.version);
  console.log("SVG Length:", svg.length);
  console.log("SVG starts with:", svg.slice(0, 100));
  console.log("SUCCESS!");
} catch (err) {
  console.error("QR Code test failed:", err);
  process.exit(1);
}
