import QRCode from "qrcode";
import jsQR from "jsqr";
import { SimpleQrCode } from "../src/lib/qr-generator";

async function testQrScanning() {
  const testUris = [
    // 1. Long URI with redundant parameters (the one Founder experienced)
    "otpauth://totp/Edclipse:edclipseadmin%40gmail.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Edclipse&algorithm=SHA1&digits=6&period=30",
    // 2. Clean standard URI
    "otpauth://totp/Edclipse:edclipseadmin%40gmail.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Edclipse",
    // 3. Short label
    "otpauth://totp/Edclipse:admin?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Edclipse",
    // 4. Long label (e.g. 50 char email)
    "otpauth://totp/Edclipse:super.long.administrator.email.address%40enterprise.subdomain.edclipse.org?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Edclipse"
  ];

  console.log("=== TESTING QR CODE SCANNABILITY WITH JSQR ===");

  for (const uri of testUris) {
    console.log(`\nTesting URI (length: ${uri.length}):`);
    console.log(`  ${uri.slice(0, 75)}...`);

    // Test A: node-qrcode (the new standard implementation)
    try {
      const qrData = QRCode.create(uri, { errorCorrectionLevel: "M" });
      const modules = qrData.modules;
      const size = modules.size;
      const margin = 4;
      const totalSize = size + margin * 2;
      const scale = 4; // 4 pixels per module
      const imgWidth = totalSize * scale;
      const imgHeight = totalSize * scale;
      const rgba = new Uint8ClampedArray(imgWidth * imgHeight * 4);

      // Fill white background
      rgba.fill(255);

      // Draw dark modules
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (modules.get(r, c)) {
            const startX = (c + margin) * scale;
            const startY = (r + margin) * scale;
            for (let dy = 0; dy < scale; dy++) {
              for (let dx = 0; dx < scale; dx++) {
                const px = ((startY + dy) * imgWidth + (startX + dx)) * 4;
                rgba[px] = 0;     // R
                rgba[px + 1] = 0; // G
                rgba[px + 2] = 0; // B
                rgba[px + 3] = 255; // A
              }
            }
          }
        }
      }

      const code = jsQR(rgba, imgWidth, imgHeight);
      if (code && code.data === uri) {
        console.log(`  ✓ QRCode (node-qrcode) Version ${qrData.version}: SCAN SUCCESS! Exact URI match!`);
      } else {
        console.log(`  ✗ QRCode (node-qrcode) Version ${qrData.version}: SCAN FAILED (result: ${code?.data || 'null'})`);
      }
    } catch (err: any) {
      console.log(`  ✗ QRCode error:`, err.message);
    }

    // Test B: SimpleQrCode (old handwritten implementation)
    try {
      const sqr = SimpleQrCode.encode(uri);
      const size = sqr["size"];
      const margin = 4;
      const totalSize = size + margin * 2;
      const scale = 4;
      const imgWidth = totalSize * scale;
      const imgHeight = totalSize * scale;
      const rgba = new Uint8ClampedArray(imgWidth * imgHeight * 4);
      rgba.fill(255);

      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (sqr["modules"][r][c]) {
            const startX = (c + margin) * scale;
            const startY = (r + margin) * scale;
            for (let dy = 0; dy < scale; dy++) {
              for (let dx = 0; dx < scale; dx++) {
                const px = ((startY + dy) * imgWidth + (startX + dx)) * 4;
                rgba[px] = 0;
                rgba[px + 1] = 0;
                rgba[px + 2] = 0;
                rgba[px + 3] = 255;
              }
            }
          }
        }
      }

      const code = jsQR(rgba, imgWidth, imgHeight);
      if (code && code.data === uri) {
        console.log(`  ✓ SimpleQrCode Version ${sqr.version}: SCAN SUCCESS! Exact URI match!`);
      } else {
        console.log(`  ✗ SimpleQrCode Version ${sqr.version}: SCAN FAILED (result: ${code ? code.data : 'UNREADABLE SYMBOL / CORRUPT PATTERNS'})`);
      }
    } catch (err: any) {
      console.log(`  ✗ SimpleQrCode error:`, err.message);
    }
  }
}

testQrScanning();
