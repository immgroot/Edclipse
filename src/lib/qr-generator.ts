/**
 * Zero-dependency QR Code generator (SVG output)
 * Generates standards-compliant QR Code Symbol (ISO/IEC 18004) for TOTP auth URLs.
 */

// QR Code Constants & Tables
const ECL_L = 1;
const ECL_M = 0;
const ECL_Q = 3;
const ECL_H = 2;

// Reed-Solomon Galois Field GF(256) tables
const GF256_EXP = new Uint8Array(512);
const GF256_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF256_EXP[i] = x;
    GF256_EXP[i + 255] = x;
    GF256_LOG[x] = i;
    x = (x << 1) ^ (x >= 128 ? 0x11d : 0);
  }
})();

function gfMultiply(x: number, y: number): number {
  if (x === 0 || y === 0) return 0;
  return GF256_EXP[GF256_LOG[x] + GF256_LOG[y]];
}

// Error-correction polynomial generator
function rsComputeGenerator(eccWords: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < eccWords; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF256_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMultiply(poly[j], factor);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, generator: Uint8Array): Uint8Array {
  const eccWords = generator.length - 1;
  const result = new Uint8Array(eccWords);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ result[0];
    for (let j = 0; j < eccWords - 1; j++) {
      result[j] = result[j + 1] ^ gfMultiply(generator[j + 1], factor);
    }
    result[eccWords - 1] = gfMultiply(generator[eccWords], factor);
  }
  return result;
}

// Capacity and structure tables for Version 1 to 10 with ECL 'M' (Medium - standard for TOTP)
interface VersionInfo {
  version: number;
  totalBytes: number;
  dataBytes: number;
  eccBytes: number;
  blocks: number;
}

const VERSIONS_M: VersionInfo[] = [
  { version: 1, totalBytes: 26, dataBytes: 16, eccBytes: 10, blocks: 1 },
  { version: 2, totalBytes: 44, dataBytes: 28, eccBytes: 16, blocks: 1 },
  { version: 3, totalBytes: 70, dataBytes: 44, eccBytes: 26, blocks: 1 },
  { version: 4, totalBytes: 100, dataBytes: 64, eccBytes: 18, blocks: 2 },
  { version: 5, totalBytes: 134, dataBytes: 86, eccBytes: 24, blocks: 2 },
  { version: 6, totalBytes: 172, dataBytes: 108, eccBytes: 16, blocks: 4 },
  { version: 7, totalBytes: 196, dataBytes: 124, eccBytes: 18, blocks: 4 },
  { version: 8, totalBytes: 242, dataBytes: 154, eccBytes: 22, blocks: 4 },
  { version: 9, totalBytes: 292, dataBytes: 182, eccBytes: 22, blocks: 5 },
  { version: 10, totalBytes: 346, dataBytes: 216, eccBytes: 26, blocks: 5 },
];

export class SimpleQrCode {
  public readonly version: number;
  private size: number;
  private modules: boolean[][];
  private isFunction: boolean[][];

  constructor(version: number) {
    this.version = version;
    this.size = version * 4 + 17;
    this.modules = Array.from({ length: this.size }, () => Array(this.size).fill(false));
    this.isFunction = Array.from({ length: this.size }, () => Array(this.size).fill(false));
  }

  private setFunctionModule(r: number, c: number, isDark: boolean) {
    this.modules[r][c] = isDark;
    this.isFunction[r][c] = true;
  }

  private drawFinderPattern(row: number, col: number) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const nr = row + r;
        const nc = col + c;
        if (nr >= 0 && nr < this.size && nc >= 0 && nc < this.size) {
          const isDark =
            (r >= 0 && r <= 6 && (c === 0 || c === 6)) ||
            (c >= 0 && c <= 6 && (r === 0 || r === 6)) ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4);
          this.setFunctionModule(nr, nc, isDark);
        }
      }
    }
  }

  private drawAlignmentPattern(row: number, col: number) {
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const isDark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
        this.setFunctionModule(row + r, col + c, isDark);
      }
    }
  }

  private drawTimingPatterns() {
    for (let i = 0; i < this.size; i++) {
      const isDark = i % 2 === 0;
      if (!this.isFunction[6][i]) this.setFunctionModule(6, i, isDark);
      if (!this.isFunction[i][6]) this.setFunctionModule(i, 6, isDark);
    }
  }

  private getAlignmentPositions(): number[] {
    if (this.version === 1) return [];
    const positions: number[][] = [
      [],
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
    ];
    return positions[this.version] || [];
  }

  private setupFunctionPatterns() {
    // 3 Finder patterns
    this.drawFinderPattern(0, 0);
    this.drawFinderPattern(0, this.size - 7);
    this.drawFinderPattern(this.size - 7, 0);

    // Timing
    this.drawTimingPatterns();

    // Alignment patterns
    const pos = this.getAlignmentPositions();
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        const r = pos[i];
        const c = pos[j];
        if (
          !(
            (r < 9 && c < 9) ||
            (r < 9 && c >= this.size - 8) ||
            (r >= this.size - 8 && c < 9)
          )
        ) {
          this.drawAlignmentPattern(r, c);
        }
      }
    }

    // Dark module
    this.setFunctionModule(this.size - 8, 8, true);

    // Reserve format info area
    for (let i = 0; i < 9; i++) {
      this.isFunction[8][i] = true;
      this.isFunction[i][8] = true;
      if (this.size - 1 - i >= 0) {
        this.isFunction[8][this.size - 1 - i] = true;
        this.isFunction[this.size - 1 - i][8] = true;
      }
    }
  }

  private drawFormatBits(mask: number) {
    // Format bits for ECL 'M' (00) and mask (000 to 111)
    const formatData = (0 << 3) | (mask & 7);
    // BCH (15, 5) code for format bits
    let rem = formatData << 10;
    const gen = 0x537;
    for (let i = 4; i >= 0; i--) {
      if ((rem >>> (i + 10)) & 1) {
        rem ^= gen << i;
      }
    }
    const bits = ((formatData << 10) | rem) ^ 0x5412;
    const getBit = (k: number) => ((bits >>> k) & 1) === 1;

    // 1. Draw around top-left finder (ISO/IEC 18004 Table 23: b14 at (8,0), b0 at (0,8))
    this.setFunctionModule(8, 0, getBit(14));
    this.setFunctionModule(8, 1, getBit(13));
    this.setFunctionModule(8, 2, getBit(12));
    this.setFunctionModule(8, 3, getBit(11));
    this.setFunctionModule(8, 4, getBit(10));
    this.setFunctionModule(8, 5, getBit(9));
    this.setFunctionModule(8, 7, getBit(8));
    this.setFunctionModule(8, 8, getBit(7));
    this.setFunctionModule(7, 8, getBit(6));
    this.setFunctionModule(5, 8, getBit(5));
    this.setFunctionModule(4, 8, getBit(4));
    this.setFunctionModule(3, 8, getBit(3));
    this.setFunctionModule(2, 8, getBit(2));
    this.setFunctionModule(1, 8, getBit(1));
    this.setFunctionModule(0, 8, getBit(0));

    // 2. Draw around bottom-left finder (7 modules: b0 to b6)
    for (let i = 0; i < 7; i++) {
      this.setFunctionModule(this.size - 1 - i, 8, getBit(i));
    }

    // 3. Draw around top-right finder (8 modules: b7 to b14)
    for (let i = 0; i < 8; i++) {
      this.setFunctionModule(8, this.size - 8 + i, getBit(7 + i));
    }
  }

  private drawData(dataBits: number[]) {
    let bitIdx = 0;
    let right = this.size - 1;
    let upward = true;

    while (right > 0) {
      if (right === 6) right--; // Skip vertical timing column

      for (let vert = 0; vert < this.size; vert++) {
        const r = upward ? this.size - 1 - vert : vert;
        for (let colOffset = 0; colOffset < 2; colOffset++) {
          const c = right - colOffset;
          if (!this.isFunction[r][c]) {
            let bit = false;
            if (bitIdx < dataBits.length) {
              bit = dataBits[bitIdx] === 1;
              bitIdx++;
            }
            // Standard mask 0: (r + c) % 2 === 0
            if ((r + c) % 2 === 0) {
              bit = !bit;
            }
            this.modules[r][c] = bit;
          }
        }
      }
      right -= 2;
      upward = !upward;
    }

    this.drawFormatBits(0); // mask 0
  }

  public static encode(text: string): SimpleQrCode {
    const rawData = new TextEncoder().encode(text);
    // Find matching Version with ECL 'M'
    let versionInfo: VersionInfo | null = null;
    for (const v of VERSIONS_M) {
      // Byte mode overhead: 4 bits mode + (8 or 16) bits char count
      const countBits = v.version < 10 ? 8 : 16;
      const totalBitLength = 4 + countBits + rawData.length * 8;
      if (Math.ceil(totalBitLength / 8) <= v.dataBytes) {
        versionInfo = v;
        break;
      }
    }

    if (!versionInfo) {
      throw new Error("Text too long for supported QR code versions (max 216 bytes)");
    }

    // Build byte bit stream
    const bitStream: number[] = [];
    const pushBits = (val: number, len: number) => {
      for (let i = len - 1; i >= 0; i--) {
        bitStream.push((val >>> i) & 1);
      }
    };

    // 1. Mode indicator (0100 for Byte mode)
    pushBits(0b0100, 4);

    // 2. Character count indicator
    const countBits = versionInfo.version < 10 ? 8 : 16;
    pushBits(rawData.length, countBits);

    // 3. Data bytes
    for (let i = 0; i < rawData.length; i++) {
      pushBits(rawData[i], 8);
    }

    // 4. Terminator (up to 4 zeros)
    const capacityBits = versionInfo.dataBytes * 8;
    const termLength = Math.min(4, capacityBits - bitStream.length);
    pushBits(0, termLength);

    // 5. Pad to byte boundary
    while (bitStream.length % 8 !== 0) {
      bitStream.push(0);
    }

    // 6. Pad with 0xEC and 0x11
    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (bitStream.length < capacityBits) {
      pushBits(padBytes[padIdx % 2], 8);
      padIdx++;
    }

    // Convert bit stream to Uint8Array
    const dataBytes = new Uint8Array(versionInfo.dataBytes);
    for (let i = 0; i < dataBytes.length; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) {
        b = (b << 1) | bitStream[i * 8 + j];
      }
      dataBytes[i] = b;
    }

    // Generate error correction blocks
    const numBlocks = versionInfo.blocks;
    const blockDataLen = Math.floor(versionInfo.dataBytes / numBlocks);
    const blockEccLen = versionInfo.eccBytes;
    const generator = rsComputeGenerator(blockEccLen);

    const dataBlocks: Uint8Array[] = [];
    const eccBlocks: Uint8Array[] = [];

    let offset = 0;
    for (let b = 0; b < numBlocks; b++) {
      const isExtra = b >= numBlocks - (versionInfo.dataBytes % numBlocks);
      const curDataLen = isExtra ? blockDataLen + 1 : blockDataLen;
      const blockData = dataBytes.slice(offset, offset + curDataLen);
      offset += curDataLen;
      const blockEcc = rsComputeRemainder(blockData, generator);
      dataBlocks.push(blockData);
      eccBlocks.push(blockEcc);
    }

    // Interleave data and ecc bytes
    const finalData: number[] = [];
    const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < dataBlocks[b].length) {
          pushByte(dataBlocks[b][i]);
        }
      }
    }
    for (let i = 0; i < blockEccLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        pushByte(eccBlocks[b][i]);
      }
    }

    function pushByte(val: number) {
      for (let k = 7; k >= 0; k--) {
        finalData.push((val >>> k) & 1);
      }
    }

    // Draw onto QR symbol
    const qr = new SimpleQrCode(versionInfo.version);
    qr.setupFunctionPatterns();
    qr.drawData(finalData);

    return qr;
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
  <rect width="100%" height="100%" fill="#ffffff" rx="8"/>
  <path d="${path.trim()}" fill="#09090b"/>
</svg>`;
  }

  public toDataUrl(size = 240, margin = 4): string {
    const svg = this.toSvg(size, margin);
    const base64 = Buffer.from(svg).toString("base64");
    return `data:image/svg+xml;base64,${base64}`;
  }
}

/**
 * Generates an SVG string representation of a QR code for the given text.
 */
export function generateQrSvg(text: string, size = 240): string {
  const qr = SimpleQrCode.encode(text);
  return qr.toSvg(size);
}

/**
 * Generates a data URL containing the QR code SVG.
 */
export function generateQrDataUrl(text: string, size = 240): string {
  const qr = SimpleQrCode.encode(text);
  return qr.toDataUrl(size);
}
