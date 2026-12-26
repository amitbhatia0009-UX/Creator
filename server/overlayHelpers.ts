import zlib from 'zlib';

export type ServerGradientPosition = 'top' | 'bottom' | 'left' | 'right';
export type ServerGradientStyle = 'linear' | 'soft' | 'intense' | 'radial' | 'bar';

export interface ServerGradientInput {
  gradientEnabled?: boolean;
  gradientColor?: string;
  gradientPosition?: string;
  gradientStyle?: string;
  gradientHeight?: number;
  gradientWidth?: number;
  gradientOpacity?: number;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function parseHexRgb(hex: string | undefined, fallback = '#0B1120'): [number, number, number] {
  const safe = typeof hex === 'string' && HEX_COLOR_RE.test(hex.trim()) ? hex.trim() : fallback;
  return [
    parseInt(safe.slice(1, 3), 16),
    parseInt(safe.slice(3, 5), 16),
    parseInt(safe.slice(5, 7), 16),
  ];
}

// CRC32 lookup table for pure-Node PNG encoding (zero native dependencies)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function interpolateAlphaStops(t: number, stops: Array<[number, number]>): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [t0, a0] = stops[i - 1];
    const [t1, a1] = stops[i];
    if (clamped <= t1) {
      const f = (clamped - t0) / Math.max(1e-6, t1 - t0);
      return a0 + (a1 - a0) * f;
    }
  }
  return stops[stops.length - 1][1];
}

/**
 * Generates an exact RGBA PNG gradient overlay matching src/lib/gradient.ts
 * across all 5 styles (linear, soft, intense, radial, bar) and 4 positions (top, bottom, left, right).
 */
export function renderGradientOverlayPng(
  outW: number,
  outH: number,
  style?: ServerGradientInput
): Buffer | null {
  if (!style?.gradientEnabled) return null;
  const opacityPct = clampNum(style.gradientOpacity, 0, 100, 80);
  if (opacityPct <= 0) return null;

  const position: ServerGradientPosition =
    style.gradientPosition === 'top' ||
    style.gradientPosition === 'bottom' ||
    style.gradientPosition === 'left' ||
    style.gradientPosition === 'right'
      ? style.gradientPosition
      : 'bottom';

  const gradStyle: ServerGradientStyle =
    style.gradientStyle === 'linear' ||
    style.gradientStyle === 'soft' ||
    style.gradientStyle === 'intense' ||
    style.gradientStyle === 'radial' ||
    style.gradientStyle === 'bar'
      ? style.gradientStyle
      : 'linear';

  const wPct = clampNum(style.gradientWidth, 10, 100, 100);
  const hPct = clampNum(style.gradientHeight, 10, 100, 55);
  const maxAlpha = Math.max(0, Math.min(1, opacityPct / 100));
  const [r, g, b] = parseHexRgb(style.gradientColor, '#0B1120');

  // Render smoothly at capped resolution (max 540px on the longest edge); FFmpeg scales bilinearly to outW×outH.
  const scale = Math.min(1, 540 / Math.max(outW, outH));
  const W = Math.max(64, Math.round(outW * scale));
  const H = Math.max(64, Math.round(outH * scale));

  let xPct: number;
  let yPct: number;
  if (position === 'top') {
    xPct = (100 - wPct) / 2;
    yPct = 0;
  } else if (position === 'left') {
    xPct = 0;
    yPct = (100 - hPct) / 2;
  } else if (position === 'right') {
    xPct = 100 - wPct;
    yPct = (100 - hPct) / 2;
  } else {
    xPct = (100 - wPct) / 2;
    yPct = 100 - hPct;
  }

  const bx = (xPct / 100) * W;
  const by = (yPct / 100) * H;
  const bw = Math.max(1, (wPct / 100) * W);
  const bh = Math.max(1, (hPct / 100) * H);
  const bxEnd = bx + bw;
  const byEnd = by + bh;

  const linearStops: Array<[number, number]> =
    gradStyle === 'soft'
      ? [
          [0, maxAlpha],
          [0.52, maxAlpha * 0.34],
          [1, 0],
        ]
      : gradStyle === 'intense'
        ? [
            [0, maxAlpha],
            [0.45, maxAlpha * 0.9],
            [0.78, maxAlpha * 0.34],
            [1, 0],
          ]
        : [
            [0, maxAlpha],
            [0.52, maxAlpha * 0.58],
            [1, 0],
          ];

  const radialOriginX = position === 'left' ? bx : position === 'right' ? bxEnd : bx + bw / 2;
  const radialOriginY = position === 'top' ? by : position === 'bottom' ? byEnd : by + bh / 2;
  const rx = Math.max(1, position === 'left' || position === 'right' ? bw : bw * 0.68);
  const ry = Math.max(1, position === 'top' || position === 'bottom' ? bh : bh * 0.68);

  const rgba = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    if (py < by || py > byEnd) continue;
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      if (px < bx || px > bxEnd) continue;

      let alpha = 0;
      if (gradStyle === 'bar') {
        alpha = maxAlpha;
      } else if (gradStyle === 'radial') {
        const nx = (px - radialOriginX) / rx;
        const ny = (py - radialOriginY) / ry;
        const dist = Math.sqrt(nx * nx + ny * ny);
        alpha = interpolateAlphaStops(dist, [
          [0, maxAlpha],
          [0.48, maxAlpha * 0.58],
          [1, 0],
        ]);
      } else {
        let t = 0;
        if (position === 'top') t = (py - by) / bh;
        else if (position === 'left') t = (px - bx) / bw;
        else if (position === 'right') t = (bxEnd - px) / bw;
        else t = (byEnd - py) / bh;
        alpha = interpolateAlphaStops(t, linearStops);
      }

      if (alpha <= 0.001) continue;
      const idx = (y * W + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    }
  }

  return encodeRgbaPng(W, H, rgba);
}

/**
 * Estimates horizontal pixel width of a line rendered in bold sans-serif by libass (Noto Sans Bold).
 * Calibrated empirically against FFmpeg/libass output so rounded boxes keep generous horizontal padding.
 */
export function estimateBoldSansWidthPx(text: string, fontPx: number): number {
  let units = 0;
  for (const ch of text) {
    if (ch === ' ') units += 0.31;
    else if ('ilI1|!.,:;\'`'.includes(ch)) units += 0.33;
    else if ('jtfr()[]{}'.includes(ch)) units += 0.44;
    else if ('mwMW@%'.includes(ch)) units += 0.96;
    else if (ch >= 'A' && ch <= 'Z') units += 0.74;
    else if (ch >= '0' && ch <= '9') units += 0.62;
    else if ('-–—_'.includes(ch)) units += 0.48;
    else units += 0.62;
  }
  return units * fontPx * 0.80;
}

/**
 * Wraps caption text to fit comfortably inside maxWidthPx using libass Noto Sans Bold width estimates.
 */
export function wrapTextByEstimatedWidth(text: string, fontPx: number, maxWidthPx: number): string[] {
  const words = text.split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (line && estimateBoldSansWidthPx(test, fontPx) > maxWidthPx) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Builds an ASS {\p1} vector drawing string for a crisp anti-aliased rounded rectangle
 * positioned with top-left origin at (0, 0).
 */
export function buildRoundedRectAssPath(width: number, height: number, radius: number): string {
  const w = Math.max(4, Math.round(width));
  const h = Math.max(4, Math.round(height));
  const r = Math.max(0, Math.min(Math.round(radius), Math.floor(Math.min(w, h) / 2)));
  if (r === 0) {
    return `m 0 0 l ${w} 0 ${w} ${h} 0 ${h}`;
  }
  const k = r * 0.55228475;
  const f = (n: number) => n.toFixed(1);
  return [
    `m ${f(r)} 0`,
    `l ${f(w - r)} 0`,
    `b ${f(w - r + k)} 0 ${f(w)} ${f(r - k)} ${f(w)} ${f(r)}`,
    `l ${f(w)} ${f(h - r)}`,
    `b ${f(w)} ${f(h - r + k)} ${f(w - r + k)} ${f(h)} ${f(w - r)} ${f(h)}`,
    `l ${f(r)} ${f(h)}`,
    `b ${f(r - k)} ${f(h)} 0 ${f(h - r + k)} 0 ${f(h - r)}`,
    `l 0 ${f(r)}`,
    `b 0 ${f(r - k)} ${f(r - k)} 0 ${f(r)} 0`,
  ].join(' ');
}

/**
 * Builds a bottom-rounded bar ASS {\p1} path (for cinema_strip bottom accent border).
 */
export function buildBottomBarAssPath(width: number, height: number, barHeight: number, radius: number): string {
  const w = Math.max(4, Math.round(width));
  const h = Math.max(4, Math.round(height));
  const bh = Math.max(2, Math.min(h, Math.round(barHeight)));
  const r = Math.max(0, Math.min(Math.round(radius), Math.floor(bh)));
  const yTop = h - bh;
  const f = (n: number) => n.toFixed(1);
  return [
    `m 0 ${f(yTop)}`,
    `l ${f(w)} ${f(yTop)}`,
    `l ${f(w)} ${f(h - r)}`,
    `b ${f(w)} ${f(h - r * 0.45)} ${f(w - r * 0.45)} ${f(h)} ${f(w - r)} ${f(h)}`,
    `l ${f(r)} ${f(h)}`,
    `b ${f(r * 0.45)} ${f(h)} 0 ${f(h - r * 0.45)} 0 ${f(h - r)}`,
    `l 0 ${f(yTop)}`,
  ].join(' ');
}

/**
 * Picks a readable foreground hex color against an accent background hex color.
 */
export function getContrastTextHex(bgHex: string | undefined): string {
  const [r, g, b] = parseHexRgb(bgHex, '#2563EB');
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '#0F172A' : '#FFFFFF';
}
