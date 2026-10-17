import QRCode from "qrcode";

/**
 * ============================================================================
 * EDCLIPSE 7.0 — STANDARDS-COMPLIANT QR CODE GENERATOR (ISO/IEC 18004)
 * ============================================================================
 * Generates verified, high-contrast, scannable QR Code symbols for TOTP authenticator
 * applications (Google Authenticator, Microsoft Authenticator, 1Password, Apple Passwords).
 *
 * Implements:
 * - Full ISO/IEC 18004 error correction (Level M) with standard penalty score mask selection.
 * - Accurate 4-module quiet zone padding.
 * - Pure-white background (#ffffff) and pure-black (#000000) foreground contrast.
 * - Vector SVG output with crispEdges and base64 SVG Data URL.
 */

export interface QrOptions {
  size?: number;
  margin?: number;
}

/**
 * Generates an SVG string representation of a QR code for the given text.
 */
export function generateQrSvg(text: string, size = 240, margin = 4): string {
  if (!text || typeof text !== "string") {
    throw new Error("QR_GENERATOR_ERROR: Valid input text is required.");
  }
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
    const modSize = qr.modules.size;
    const totalDim = modSize + margin * 2;
    let path = "";

    for (let r = 0; r < modSize; r++) {
      for (let c = 0; c < modSize; c++) {
        if (qr.modules.get(r, c)) {
          const x = c + margin;
          const y = r + margin;
          path += `M${x},${y}h1v1h-1z `;
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalDim} ${totalDim}" width="${size}" height="${size}" shape-rendering="crispEdges">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <path d="${path.trim()}" fill="#000000"/>
</svg>`;
  } catch (err: any) {
    console.error("QR Generation failed:", err);
    throw new Error(`QR_GENERATION_FAILED: ${err?.message || "Failed to generate QR code"}`);
  }
}

/**
 * Generates a data URL containing the QR code SVG.
 */
export function generateQrDataUrl(text: string, size = 240, margin = 4): string {
  const svg = generateQrSvg(text, size, margin);
  const base64 = Buffer.from(svg).toString("base64");
  return `data:image/svg+xml;base64,${base64}`;
}

/**
 * SimpleQrCode wrapper for backwards compatibility across internal tests.
 */
export class SimpleQrCode {
  public readonly version: number;
  public readonly size: number;
  public readonly modules: boolean[][];

  constructor(text: string) {
    const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
    this.version = qr.version;
    this.size = qr.modules.size;
    this.modules = Array.from({ length: this.size }, (_, r) =>
      Array.from({ length: this.size }, (_, c) => Boolean(qr.modules.get(r, c)))
    );
  }

  public static encode(text: string): SimpleQrCode {
    return new SimpleQrCode(text);
  }

  public toSvg(size = 240, margin = 4): string {
    const totalDim = this.size + margin * 2;
    let path = "";
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (this.modules[r][c]) {
          const x = c + margin;
          const y = r + margin;
          path += `M${x},${y}h1v1h-1z `;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalDim} ${totalDim}" width="${size}" height="${size}" shape-rendering="crispEdges">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <path d="${path.trim()}" fill="#000000"/>
</svg>`;
  }

  public toDataUrl(size = 240, margin = 4): string {
    const svg = this.toSvg(size, margin);
    const base64 = Buffer.from(svg).toString("base64");
    return `data:image/svg+xml;base64,${base64}`;
  }
}
