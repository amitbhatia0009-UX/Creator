import type { ReelRecord } from '../types';

export type ThumbnailExportFormat = 'png' | 'jpeg' | 'gif' | 'webp' | 'eps';

export const THUMBNAIL_FORMAT_OPTIONS: Array<{
  id: ThumbnailExportFormat;
  label: string;
  ext: string;
  mime: string;
  note: string;
}> = [
  { id: 'png', label: 'PNG', ext: 'png', mime: 'image/png', note: 'Lossless high-resolution' },
  { id: 'jpeg', label: 'JPEG', ext: 'jpg', mime: 'image/jpeg', note: 'Compact upload-ready' },
  { id: 'webp', label: 'WebP', ext: 'webp', mime: 'image/webp', note: 'Modern crisp web image' },
  { id: 'gif', label: 'GIF', ext: 'gif', mime: 'image/gif', note: '256-color universal GIF' },
  { id: 'eps', label: 'EPS', ext: 'eps', mime: 'application/postscript', note: 'Print / design EPS Level 3' },
];

export interface ExtractedTimelineFrame {
  id: string;
  timeSec: number;
  label: string;
  captionText: string;
  dataUrl: string;
  imageUrl?: string;
  score?: number;
  reason?: string;
}

const PROXYABLE_HOSTS = new Set([
  'i.ytimg.com',
  'img.youtube.com',
  'images.unsplash.com',
  'images.pexels.com',
]);

export function resolveCanvasSafeImageUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && PROXYABLE_HOSTS.has(parsed.hostname.toLowerCase())) {
      return `/api/media/thumbnail-proxy?url=${encodeURIComponent(parsed.toString())}`;
    }
  } catch {
    // fallback to original URL
  }
  return trimmed;
}

export async function loadCanvasImage(rawUrl: string): Promise<HTMLImageElement | null> {
  if (!rawUrl) return null;
  const safeSrc = resolveCanvasSafeImageUrl(rawUrl);
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(safeSrc)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = safeSrc;
  });
}

function getNearestCaptionText(reel: ReelRecord | null, relTimeSec: number): string {
  if (!reel || !Array.isArray(reel.captions) || reel.captions.length === 0) return '';
  const hit = reel.captions.find((c) => relTimeSec >= c.startSec - 0.5 && relTimeSec <= c.endSec + 0.5);
  return (hit?.text || '').slice(0, 120);
}

/**
 * Extracts evenly spaced JPEG candidate frames directly from a browser-readable video URL.
 */
export async function extractCandidateFramesFromVideo(
  videoUrl: string,
  startSec: number,
  durationSec: number,
  reel: ReelRecord | null,
  count = 6
): Promise<ExtractedTimelineFrame[]> {
  if (!videoUrl) return [];

  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (/^https?:\/\//i.test(videoUrl)) {
      video.crossOrigin = 'anonymous';
    }

    let settled = false;
    const finish = (frames: ExtractedTimelineFrame[]) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      video.pause();
      video.removeAttribute('src');
      video.load();
      resolve(frames);
    };

    const timeoutId = window.setTimeout(() => finish([]), 15000);

    video.onerror = () => finish([]);

    video.onloadedmetadata = async () => {
      try {
        const mediaDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 30;
        const winStart = Math.max(0, Math.min(mediaDur - 0.5, startSec || 0));
        const winDur = Math.max(1, Math.min(mediaDur - winStart, durationSec || mediaDur));
        const total = Math.max(2, Math.min(8, count));

        const targetW = 480;
        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        const targetH = Math.max(160, Math.round((targetW * vh) / vw));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish([]);
          return;
        }

        const frames: ExtractedTimelineFrame[] = [];
        for (let i = 0; i < total; i += 1) {
          const frac = total === 1 ? 0.5 : 0.08 + (0.84 * i) / (total - 1);
          const relSec = Number((winDur * frac).toFixed(2));
          const absSec = Math.max(0, Math.min(mediaDur - 0.05, winStart + relSec));

          await new Promise<void>((resSeek) => {
            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked);
              resSeek();
            };
            const fallback = window.setTimeout(() => {
              video.removeEventListener('seeked', onSeeked);
              resSeek();
            }, 2500);
            video.addEventListener('seeked', () => {
              window.clearTimeout(fallback);
              onSeeked();
            }, { once: true });
            try {
              video.currentTime = absSec;
            } catch {
              window.clearTimeout(fallback);
              resSeek();
            }
          });

          ctx.drawImage(video, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          const mins = Math.floor(absSec / 60);
          const secs = Math.floor(absSec % 60);
          frames.push({
            id: `frame_${i}_${Math.round(absSec * 10)}`,
            timeSec: absSec,
            label: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
            captionText: getNearestCaptionText(reel, relSec),
            dataUrl,
          });
        }
        finish(frames);
      } catch {
        finish([]);
      }
    };

    video.src = videoUrl;
  });
}

/**
 * Extracts YouTube timeline storyboard frames (maxresdefault, hq1, hq2, hq3) as candidate frames.
 */
export function buildFallbackCandidateFrames(reel: ReelRecord): ExtractedTimelineFrame[] {
  const candidates: ExtractedTimelineFrame[] = [];
  const rawThumb = (reel.thumbnailUrl || '').trim();
  const ytMatch = rawThumb.match(/\/vi\/([a-zA-Z0-9_-]{11})\//);

  const baseDur = Math.max(10, reel.durationSec || 30);

  if (ytMatch && ytMatch[1]) {
    const id = ytMatch[1];
    const variants = [
      { key: 'cover', url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, t: 0, label: 'Cover' },
      { key: 't1', url: `https://i.ytimg.com/vi/${id}/hq1.jpg`, t: baseDur * 0.25, label: '25%' },
      { key: 't2', url: `https://i.ytimg.com/vi/${id}/hq2.jpg`, t: baseDur * 0.5, label: '50%' },
      { key: 't3', url: `https://i.ytimg.com/vi/${id}/hq3.jpg`, t: baseDur * 0.75, label: '75%' },
    ];
    for (const v of variants) {
      candidates.push({
        id: `yt_${v.key}`,
        timeSec: Number(v.t.toFixed(1)),
        label: v.label,
        captionText: getNearestCaptionText(reel, v.t),
        dataUrl: '',
        imageUrl: v.url,
      });
    }
  } else if (rawThumb) {
    candidates.push({
      id: 'reel_cover',
      timeSec: reel.startSec || 0,
      label: 'Current',
      captionText: getNearestCaptionText(reel, 0),
      dataUrl: '',
      imageUrl: rawThumb,
    });
  }

  return candidates;
}

/**
 * Pure-TypeScript GIF89a encoder with a 256-color palette (6x7x6 RGB cube + 4 grayscale)
 * and variable-code-size LZW compression. Produces a valid universal .gif file.
 */
function encodeCanvasToGifBlob(sourceCanvas: HTMLCanvasElement): Blob {
  // Keep GIF fast & lightweight while preserving exact aspect ratio
  const maxSide = 960;
  const scale = Math.min(1, maxSide / Math.max(sourceCanvas.width, sourceCanvas.height));
  const width = Math.max(1, Math.round(sourceCanvas.width * scale));
  const height = Math.max(1, Math.round(sourceCanvas.height * scale));

  const work = document.createElement('canvas');
  work.width = width;
  work.height = height;
  const ctx = work.getContext('2d');
  if (!ctx) throw new Error('Could not prepare GIF canvas.');
  ctx.drawImage(sourceCanvas, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  // Build 256-color global color table: 6*7*6 = 252 RGB + 4 pure grays
  const palette = new Uint8Array(256 * 3);
  let pIdx = 0;
  for (let r = 0; r < 6; r += 1) {
    for (let g = 0; g < 7; g += 1) {
      for (let b = 0; b < 6; b += 1) {
        palette[pIdx++] = Math.round((r * 255) / 5);
        palette[pIdx++] = Math.round((g * 255) / 6);
        palette[pIdx++] = Math.round((b * 255) / 5);
      }
    }
  }
  for (const gray of [0, 85, 170, 255]) {
    palette[pIdx++] = gray;
    palette[pIdx++] = gray;
    palette[pIdx++] = gray;
  }

  // Ordered 4x4 Bayer matrix for smooth gradient dithering
  const bayer4 = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
  ];
  const indexed = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      const i = (rowOff + x) * 4;
      const d = (bayer4[((y & 3) << 2) | (x & 3)] - 7.5) * 2.2;
      const rv = Math.max(0, Math.min(255, data[i] + d));
      const gv = Math.max(0, Math.min(255, data[i + 1] + d));
      const bv = Math.max(0, Math.min(255, data[i + 2] + d));
      const ri = Math.round((rv * 5) / 255);
      const gi = Math.round((gv * 6) / 255);
      const bi = Math.round((bv * 5) / 255);
      indexed[rowOff + x] = ri * 42 + gi * 6 + bi;
    }
  }

  // LZW encoder (minCodeSize = 8)
  const out: number[] = [];
  const pushU16 = (v: number) => {
    out.push(v & 0xff, (v >> 8) & 0xff);
  };

  // GIF89a header
  out.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // "GIF89a"
  pushU16(width);
  pushU16(height);
  out.push(0xf7, 0x00, 0x00); // Global color table flag (1), color res (7), sorted (0), size (7 -> 256)
  for (let i = 0; i < palette.length; i += 1) out.push(palette[i]);

  // Image Descriptor
  out.push(0x2c);
  pushU16(0);
  pushU16(0);
  pushU16(width);
  pushU16(height);
  out.push(0x00); // no local color table

  const minCodeSize = 8;
  out.push(minCodeSize);

  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const MAX_CODE = 4096;

  // Bit packer into GIF sub-blocks (max 255 bytes each)
  let bitBuf = 0;
  let bitCount = 0;
  let block: number[] = [];
  const flushBlock = () => {
    if (block.length > 0) {
      out.push(block.length);
      for (let i = 0; i < block.length; i += 1) out.push(block[i]);
      block = [];
    }
  };
  const writeCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      block.push(bitBuf & 0xff);
      if (block.length === 255) flushBlock();
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  // Fast flat dictionary: table[prefix * 256 + byte] -> code (Int32Array of size 4096*256 is 4MB)
  const dict = new Int32Array(MAX_CODE * 256);
  dict.fill(-1);
  const resetDict = () => {
    dict.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeCode(clearCode);
  let prefix = indexed[0];
  for (let i = 1; i < indexed.length; i += 1) {
    const k = indexed[i];
    const key = (prefix << 8) | k;
    const found = dict[key];
    if (found !== -1) {
      prefix = found;
    } else {
      writeCode(prefix);
      if (nextCode < MAX_CODE) {
        dict[key] = nextCode;
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize += 1;
        }
        nextCode += 1;
      } else {
        writeCode(clearCode);
        resetDict();
      }
      prefix = k;
    }
  }
  writeCode(prefix);
  writeCode(eoiCode);
  if (bitCount > 0) {
    block.push(bitBuf & 0xff);
  }
  flushBlock();
  out.push(0x00); // Block terminator
  out.push(0x3b); // GIF Trailer

  return new Blob([new Uint8Array(out)], { type: 'image/gif' });
}

/**
 * Pure-TypeScript Encapsulated PostScript (EPS Level 3) exporter.
 * Embeds the rendered RGB canvas cleanly using ASCIIHexDecode so Illustrator, Photoshop, Inkscape, and Preview open it natively.
 */
function encodeCanvasToEpsBlob(sourceCanvas: HTMLCanvasElement, title: string): Blob {
  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(sourceCanvas.width, sourceCanvas.height));
  const width = Math.max(1, Math.round(sourceCanvas.width * scale));
  const height = Math.max(1, Math.round(sourceCanvas.height * scale));

  const work = document.createElement('canvas');
  work.width = width;
  work.height = height;
  const ctx = work.getContext('2d');
  if (!ctx) throw new Error('Could not prepare EPS canvas.');
  ctx.fillStyle = '#0B1120';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(sourceCanvas, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  const safeTitle = (title || 'thumbnail').replace(/[\r\n()]+/g, ' ').slice(0, 64);
  const hexChars = '0123456789ABCDEF';
  const lines: string[] = [
    '%!PS-Adobe-3.0 EPSF-3.0',
    `%%Title: (${safeTitle})`,
    '%%Creator: Reel Creator Thumbnail Studio',
    `%%BoundingBox: 0 0 ${width} ${height}`,
    `%%HiResBoundingBox: 0.0 0.0 ${width}.0 ${height}.0`,
    '%%LanguageLevel: 3',
    '%%EndComments',
    'gsave',
    `${width} ${height} scale`,
    '/DeviceRGB setcolorspace',
    '<<',
    '  /ImageType 1',
    `  /Width ${width}`,
    `  /Height ${height}`,
    '  /BitsPerComponent 8',
    '  /Decode [0 1 0 1 0 1]',
    `  /ImageMatrix [${width} 0 0 -${height} 0 ${height}]`,
    '  /DataSource currentfile /ASCIIHexDecode filter',
    '>> image',
  ];

  // Stream RGB bytes as 76-char uppercase ASCII hex lines
  const rowChars = new Array<string>(76);
  let col = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    rowChars[col++] = hexChars[r >> 4];
    rowChars[col++] = hexChars[r & 15];
    if (col === 76) {
      lines.push(rowChars.join(''));
      col = 0;
    }
    rowChars[col++] = hexChars[g >> 4];
    rowChars[col++] = hexChars[g & 15];
    if (col === 76) {
      lines.push(rowChars.join(''));
      col = 0;
    }
    rowChars[col++] = hexChars[b >> 4];
    rowChars[col++] = hexChars[b & 15];
    if (col === 76) {
      lines.push(rowChars.join(''));
      col = 0;
    }
  }
  if (col > 0) {
    lines.push(rowChars.slice(0, col).join(''));
  }
  lines.push('>');
  lines.push('grestore');
  lines.push('showpage');
  lines.push('%%EOF');

  return new Blob([lines.join('\n') + '\n'], { type: 'application/postscript' });
}

export async function exportCanvasAsFormat(
  canvas: HTMLCanvasElement,
  format: ThumbnailExportFormat,
  title = 'thumbnail'
): Promise<{ blob: Blob; ext: string; mime: string }> {
  const meta = THUMBNAIL_FORMAT_OPTIONS.find((f) => f.id === format) ?? THUMBNAIL_FORMAT_OPTIONS[0];

  if (format === 'png') {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG export failed.');
    return { blob, ext: meta.ext, mime: meta.mime };
  }

  if (format === 'jpeg') {
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const fctx = flat.getContext('2d');
    if (!fctx) throw new Error('JPEG export failed.');
    fctx.fillStyle = '#0B1120';
    fctx.fillRect(0, 0, flat.width, flat.height);
    fctx.drawImage(canvas, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => flat.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) throw new Error('JPEG export failed.');
    return { blob, ext: meta.ext, mime: meta.mime };
  }

  if (format === 'webp') {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.92));
    if (!blob || blob.type !== 'image/webp') {
      throw new Error('WebP encoding is not supported by this browser. Try PNG or JPEG.');
    }
    return { blob, ext: meta.ext, mime: meta.mime };
  }

  if (format === 'gif') {
    const blob = encodeCanvasToGifBlob(canvas);
    return { blob, ext: meta.ext, mime: meta.mime };
  }

  // EPS Level 3
  const blob = encodeCanvasToEpsBlob(canvas, title);
  return { blob, ext: meta.ext, mime: meta.mime };
}
