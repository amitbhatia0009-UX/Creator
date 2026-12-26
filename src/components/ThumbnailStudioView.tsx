import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  GripHorizontal,
  Image as ImageIcon,
  Loader2,
  Move,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { CAPTION_FONT_OPTIONS, type ReelRecord } from '../types';
import { downloadBlobFile } from '../lib/download';
import {
  buildFallbackCandidateFrames,
  exportCanvasAsFormat,
  extractCandidateFramesFromVideo,
  loadCanvasImage,
  resolveCanvasSafeImageUrl,
  THUMBNAIL_FORMAT_OPTIONS,
  type ExtractedTimelineFrame,
  type ThumbnailExportFormat,
} from '../lib/thumbnailExport';
import {
  DEFAULT_GRADIENT_CONFIG,
  drawGradientOverlay,
  GRADIENT_POSITION_OPTIONS,
  GRADIENT_STYLE_OPTIONS,
  GRADIENT_SWATCHES,
  type GradientConfig,
} from '../lib/gradient';

type ThumbTemplate =
  | 'split_impact'
  | 'split_right'
  | 'editorial_dark'
  | 'bold_center'
  | 'spotlight_left'
  | 'spotlight_right'
  | 'top_banner'
  | 'bottom_banner'
  | 'framed_card'
  | 'split_vertical'
  | 'magazine_cover'
  | 'side_stripe'
  | 'corner_badge'
  | 'cinema_bars';

const RIGHT_PANEL_HEIGHT_KEY = 'cadence_thumb_right_panel_h_v1';
const DEFAULT_RIGHT_PANEL_HEIGHT = 680;
const MIN_RIGHT_PANEL_HEIGHT = 320;
const MAX_RIGHT_PANEL_HEIGHT = 1200;

function readInitialRightPanelHeight(): number {
  try {
    const raw = window.localStorage.getItem(RIGHT_PANEL_HEIGHT_KEY);
    const num = Number(raw);
    if (Number.isFinite(num) && num >= MIN_RIGHT_PANEL_HEIGHT && num <= MAX_RIGHT_PANEL_HEIGHT) {
      return Math.round(num);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_RIGHT_PANEL_HEIGHT;
}

type DragTarget = 'group' | 'kicker' | 'headline' | 'subtext' | 'bg';

interface NormalizedOffset {
  dx: number;
  dy: number;
}

interface TextOffsets {
  group: NormalizedOffset;
  kicker: NormalizedOffset;
  headline: NormalizedOffset;
  subtext: NormalizedOffset;
}

const ZERO_OFFSETS: TextOffsets = {
  group: { dx: 0, dy: 0 },
  kicker: { dx: 0, dy: 0 },
  headline: { dx: 0, dy: 0 },
  subtext: { dx: 0, dy: 0 },
};

interface NormBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface RenderedTextBoxes {
  kicker: NormBox | null;
  headline: NormBox | null;
  subtext: NormBox | null;
  group: NormBox | null;
}

type ThumbPlatformId =
  | 'youtube'
  | 'facebook'
  | 'instagram'
  | 'mojo'
  | 'tiktok'
  | 'snapchat'
  | 'linkedin';

interface ThumbPlatformPreset {
  id: ThumbPlatformId;
  platform: string;
  format: string;
  ratioLabel: string;
  width: number;
  height: number;
  safeBottomPct?: number;
  accentDot: string;
}

interface ConceptSuggestion {
  headline: string;
  kicker: string;
  subtext?: string;
  template: string;
  accentColor: string;
}

interface RenderStyleOpts {
  template: ThumbTemplate;
  kicker: string;
  headline: string;
  subtext: string;
  fontFamily: string;
  accentColor: string;
  fontColor: string;
  kickerSizePct: number;
  headlineSizePct: number;
  subtextSizePct: number;
  brightness: number;
  contrast: number;
  vignette: number;
  offsets: TextOffsets;
  bgOffset: NormalizedOffset;
  bgScale: number;
  gradient: GradientConfig;
}

interface ThumbnailStudioViewProps {
  reels: ReelRecord[];
  activeReelId: string;
}

const PLATFORM_PRESETS: ThumbPlatformPreset[] = [
  {
    id: 'youtube',
    platform: 'YouTube',
    format: 'Thumbnail',
    ratioLabel: '16:9',
    width: 1280,
    height: 720,
    accentDot: '#FF0000',
  },
  {
    id: 'facebook',
    platform: 'Facebook',
    format: 'Video cover',
    ratioLabel: '1.91:1',
    width: 1200,
    height: 630,
    accentDot: '#1877F2',
  },
  {
    id: 'instagram',
    platform: 'Instagram',
    format: 'Reels cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.2,
    accentDot: '#E1306C',
  },
  {
    id: 'mojo',
    platform: 'Mojo',
    format: 'Story cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.18,
    accentDot: '#7C3AED',
  },
  {
    id: 'tiktok',
    platform: 'TikTok',
    format: 'Cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.22,
    accentDot: '#0F172A',
  },
  {
    id: 'snapchat',
    platform: 'Snapchat',
    format: 'Spotlight cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.2,
    accentDot: '#EAB308',
  },
  {
    id: 'linkedin',
    platform: 'LinkedIn',
    format: 'Video cover',
    ratioLabel: '1.91:1',
    width: 1200,
    height: 627,
    accentDot: '#0A66C2',
  },
];

const TEMPLATES: Array<{ id: ThumbTemplate; label: string }> = [
  { id: 'split_impact', label: 'Split impact (photo right)' },
  { id: 'split_right', label: 'Split impact (photo left)' },
  { id: 'editorial_dark', label: 'Editorial dark' },
  { id: 'bold_center', label: 'Bold center' },
  { id: 'spotlight_left', label: 'Spotlight left' },
  { id: 'spotlight_right', label: 'Spotlight right' },
  { id: 'top_banner', label: 'Top banner' },
  { id: 'bottom_banner', label: 'Bottom banner' },
  { id: 'framed_card', label: 'Floating card' },
  { id: 'split_vertical', label: 'Diagonal slash' },
  { id: 'magazine_cover', label: 'Magazine cover' },
  { id: 'side_stripe', label: 'Side accent stripe' },
  { id: 'corner_badge', label: 'Corner frame' },
  { id: 'cinema_bars', label: 'Cinema letterbox' },
];

const ACCENT_SWATCHES = [
  '#2563EB',
  '#EF4444',
  '#F59E0B',
  '#10B981',
  '#8B5CF6',
  '#FFFFFF',
  '#0F172A',
];

const FONT_SWATCHES = [
  '#FFFFFF',
  '#FACC15',
  '#93C5FD',
  '#86EFAC',
  '#FDBA74',
  '#F8FAFC',
  '#0F172A',
];

function getContrastTextColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.62 ? '#0F172A' : '#FFFFFF';
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(255,255,255,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function unionBoxes(boxes: Array<NormBox | null>): NormBox | null {
  const valid = boxes.filter((b): b is NormBox => Boolean(b));
  if (valid.length === 0) return null;
  let minX = valid[0].x;
  let minY = valid[0].y;
  let maxX = valid[0].x + valid[0].w;
  let maxY = valid[0].y + valid[0].h;
  for (let i = 1; i < valid.length; i += 1) {
    minX = Math.min(minX, valid[i].x);
    minY = Math.min(minY, valid[i].y);
    maxX = Math.max(maxX, valid[i].x + valid[i].w);
    maxY = Math.max(maxY, valid[i].y + valid[i].h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function hasAnyCustomOffset(offsets: TextOffsets): boolean {
  return (
    Math.abs(offsets.group.dx) > 0.001 ||
    Math.abs(offsets.group.dy) > 0.001 ||
    Math.abs(offsets.kicker.dx) > 0.001 ||
    Math.abs(offsets.kicker.dy) > 0.001 ||
    Math.abs(offsets.headline.dx) > 0.001 ||
    Math.abs(offsets.headline.dy) > 0.001 ||
    Math.abs(offsets.subtext.dx) > 0.001 ||
    Math.abs(offsets.subtext.dy) > 0.001
  );
}

function renderThumbnailToCanvas(
  canvas: HTMLCanvasElement,
  preset: ThumbPlatformPreset,
  img: HTMLImageElement | null,
  opts: RenderStyleOpts
): RenderedTextBoxes {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { kicker: null, headline: null, subtext: null, group: null };

  const W = preset.width;
  const H = preset.height;
  canvas.width = W;
  canvas.height = H;

  const aspect = W / H;
  const isPortrait = aspect < 0.9;
  const isSquare = aspect >= 0.9 && aspect <= 1.15;
  const isLandscape = aspect > 1.15;
  const minSide = Math.min(W, H);
  const padX = Math.round(W * (isLandscape ? 0.06 : 0.08));
  const safeBottomOffset = H * (preset.safeBottomPct ?? 0.08);
  const isSplit = opts.template === 'split_impact';
  const isSplitRight = opts.template === 'split_right';
  const isTopBanner = opts.template === 'top_banner';
  const isBottomBanner = opts.template === 'bottom_banner';
  const isFramedCard = opts.template === 'framed_card';
  const isDiagonal = opts.template === 'split_vertical';
  const isSpotlightRight = opts.template === 'spotlight_right';
  const isMagazine = opts.template === 'magazine_cover';
  const isSideStripe = opts.template === 'side_stripe';
  const isCornerFrame = opts.template === 'corner_badge';
  const isCinemaBars = opts.template === 'cinema_bars';

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0B1120';
  ctx.fillRect(0, 0, W, H);

  const drawBgInRect = (tx: number, ty: number, tw: number, th: number) => {
    if (!img || img.naturalWidth <= 0) return;
    const baseScale = Math.max(tw / img.naturalWidth, th / img.naturalHeight);
    const zoom = Math.max(1, Math.min(2.5, opts.bgScale / 100));
    const scale = baseScale * zoom;
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const drawX = tx + (tw - dw) / 2 + opts.bgOffset.dx * tw;
    const drawY = ty + (th - dh) / 2 + opts.bgOffset.dy * th;
    ctx.beginPath();
    ctx.rect(tx, ty, tw, th);
    ctx.clip();
    ctx.drawImage(img, drawX, drawY, dw, dh);
  };

  if (img && img.naturalWidth > 0) {
    ctx.save();
    ctx.filter = `brightness(${opts.brightness}%) contrast(${opts.contrast}%)`;
    if (isSplit && isLandscape) {
      drawBgInRect(W * 0.44, 0, W * 0.56, H);
    } else if (isSplit && !isLandscape) {
      drawBgInRect(0, 0, W, H * (isPortrait ? 0.54 : 0.56));
    } else if (isSplitRight && isLandscape) {
      drawBgInRect(0, 0, W * 0.56, H);
    } else if (isSplitRight && !isLandscape) {
      const topH = H * (isPortrait ? 0.44 : 0.42);
      drawBgInRect(0, topH, W, H - topH);
    } else if (isTopBanner) {
      const topH = H * (isPortrait ? 0.36 : 0.38);
      drawBgInRect(0, topH, W, H - topH);
    } else if (isBottomBanner) {
      const bandH = H * (isPortrait ? 0.38 : 0.4);
      drawBgInRect(0, 0, W, H - bandH);
    } else {
      drawBgInRect(0, 0, W, H);
    }
    ctx.restore();
  }

  // Template scrims
  if (isSplit && isLandscape) {
    const splitGrad = ctx.createLinearGradient(0, 0, W * 0.68, 0);
    splitGrad.addColorStop(0, '#0B1120');
    splitGrad.addColorStop(0.68, '#0B1120');
    splitGrad.addColorStop(1, 'rgba(11,17,32,0)');
    ctx.fillStyle = splitGrad;
    ctx.fillRect(0, 0, W, H);
  } else if (isSplit && !isLandscape) {
    const splitGrad = ctx.createLinearGradient(0, H * 0.25, 0, H * 0.62);
    splitGrad.addColorStop(0, 'rgba(11,17,32,0)');
    splitGrad.addColorStop(1, '#0B1120');
    ctx.fillStyle = splitGrad;
    ctx.fillRect(0, 0, W, H);
  } else if (isSplitRight && isLandscape) {
    const splitGrad = ctx.createLinearGradient(W, 0, W * 0.32, 0);
    splitGrad.addColorStop(0, '#0B1120');
    splitGrad.addColorStop(0.68, '#0B1120');
    splitGrad.addColorStop(1, 'rgba(11,17,32,0)');
    ctx.fillStyle = splitGrad;
    ctx.fillRect(0, 0, W, H);
  } else if (isSplitRight && !isLandscape) {
    const splitGrad = ctx.createLinearGradient(0, H * 0.72, 0, H * 0.38);
    splitGrad.addColorStop(0, 'rgba(11,17,32,0)');
    splitGrad.addColorStop(1, '#0B1120');
    ctx.fillStyle = splitGrad;
    ctx.fillRect(0, 0, W, H);
  } else if (isTopBanner) {
    const bandH = H * (isPortrait ? 0.4 : 0.42);
    ctx.fillStyle = '#0B1120';
    ctx.fillRect(0, 0, W, bandH);
    ctx.fillStyle = opts.accentColor;
    ctx.fillRect(0, bandH, W, Math.max(6, Math.round(H * 0.01)));
  } else if (isBottomBanner) {
    const bandH = H * (isPortrait ? 0.38 : 0.4);
    const bandY = H - bandH;
    ctx.fillStyle = '#0B1120';
    ctx.fillRect(0, bandY, W, bandH);
    ctx.fillStyle = opts.accentColor;
    ctx.fillRect(0, bandY - Math.max(6, Math.round(H * 0.01)), W, Math.max(6, Math.round(H * 0.01)));
  } else if (isDiagonal) {
    ctx.save();
    ctx.fillStyle = 'rgba(11,17,32,0.92)';
    ctx.beginPath();
    if (isLandscape) {
      ctx.moveTo(0, 0);
      ctx.lineTo(W * 0.62, 0);
      ctx.lineTo(W * 0.46, H);
      ctx.lineTo(0, H);
    } else {
      ctx.moveTo(0, H * 0.44);
      ctx.lineTo(W, H * 0.34);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = opts.accentColor;
    ctx.lineWidth = Math.max(6, Math.round(minSide * 0.012));
    ctx.beginPath();
    if (isLandscape) {
      ctx.moveTo(W * 0.62, 0);
      ctx.lineTo(W * 0.46, H);
    } else {
      ctx.moveTo(0, H * 0.44);
      ctx.lineTo(W, H * 0.34);
    }
    ctx.stroke();
    ctx.restore();
  } else if (opts.template === 'editorial_dark' || isCornerFrame) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(11,17,32,0.2)');
    grad.addColorStop(0.5, 'rgba(11,17,32,0.48)');
    grad.addColorStop(1, 'rgba(11,17,32,0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else if (isMagazine) {
    const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.32);
    topGrad.addColorStop(0, 'rgba(11,17,32,0.72)');
    topGrad.addColorStop(1, 'rgba(11,17,32,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, H * 0.32);
    const botGrad = ctx.createLinearGradient(0, H * 0.38, 0, H);
    botGrad.addColorStop(0, 'rgba(11,17,32,0)');
    botGrad.addColorStop(0.65, 'rgba(11,17,32,0.78)');
    botGrad.addColorStop(1, 'rgba(11,17,32,0.95)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H * 0.38, W, H * 0.62);
  } else if (isSideStripe) {
    const grad = isLandscape
      ? ctx.createLinearGradient(0, 0, W * 0.85, 0)
      : ctx.createLinearGradient(0, H * 0.15, 0, H);
    grad.addColorStop(0, 'rgba(11,17,32,0.92)');
    grad.addColorStop(0.6, 'rgba(11,17,32,0.58)');
    grad.addColorStop(1, isLandscape ? 'rgba(11,17,32,0.12)' : 'rgba(11,17,32,0.86)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    const stripeW = Math.max(14, Math.round(W * (isLandscape ? 0.022 : 0.032)));
    ctx.fillStyle = opts.accentColor;
    ctx.fillRect(0, 0, stripeW, H);
  } else if (isCinemaBars) {
    ctx.fillStyle = 'rgba(11,17,32,0.34)';
    ctx.fillRect(0, 0, W, H);
  } else if (opts.template === 'spotlight_left') {
    const grad = isLandscape
      ? ctx.createLinearGradient(0, 0, W * 0.85, 0)
      : ctx.createLinearGradient(0, H * 0.15, 0, H);
    grad.addColorStop(0, 'rgba(11,17,32,0.92)');
    grad.addColorStop(0.58, 'rgba(11,17,32,0.62)');
    grad.addColorStop(1, isLandscape ? 'rgba(11,17,32,0.1)' : 'rgba(11,17,32,0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else if (isSpotlightRight) {
    const grad = isLandscape
      ? ctx.createLinearGradient(W, 0, W * 0.15, 0)
      : ctx.createLinearGradient(0, H * 0.15, 0, H);
    grad.addColorStop(0, 'rgba(11,17,32,0.92)');
    grad.addColorStop(0.58, 'rgba(11,17,32,0.62)');
    grad.addColorStop(1, isLandscape ? 'rgba(11,17,32,0.1)' : 'rgba(11,17,32,0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else if (isFramedCard) {
    ctx.fillStyle = 'rgba(11,17,32,0.26)';
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = `rgba(11,17,32,${0.32 + opts.vignette / 220})`;
    ctx.fillRect(0, 0, W, H);
  }

  // Vignette
  const vGrad = ctx.createRadialGradient(
    W / 2,
    H / 2,
    minSide * 0.28,
    W / 2,
    H / 2,
    Math.max(W, H) * 0.72
  );
  vGrad.addColorStop(0, 'rgba(0,0,0,0)');
  vGrad.addColorStop(1, `rgba(0,0,0,${opts.vignette / 100})`);
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, W, H);

  // User-configurable Gradient Overlay (rendered below frame accents & text for legibility)
  drawGradientOverlay(ctx, W, H, opts.gradient);

  // Decorative overlays for corner_badge & cinema_bars
  if (isCornerFrame) {
    const inset = Math.round(minSide * 0.055);
    const cornerLen = Math.round(minSide * 0.09);
    const thick = Math.max(4, Math.round(minSide * 0.009));
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = Math.max(2, Math.round(minSide * 0.003));
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    ctx.strokeStyle = opts.accentColor;
    ctx.lineWidth = thick;
    ctx.beginPath();
    // TL
    ctx.moveTo(inset, inset + cornerLen);
    ctx.lineTo(inset, inset);
    ctx.lineTo(inset + cornerLen, inset);
    // TR
    ctx.moveTo(W - inset - cornerLen, inset);
    ctx.lineTo(W - inset, inset);
    ctx.lineTo(W - inset, inset + cornerLen);
    // BL
    ctx.moveTo(inset, H - inset - cornerLen);
    ctx.lineTo(inset, H - inset);
    ctx.lineTo(inset + cornerLen, H - inset);
    // BR
    ctx.moveTo(W - inset - cornerLen, H - inset);
    ctx.lineTo(W - inset, H - inset);
    ctx.lineTo(W - inset, H - inset - cornerLen);
    ctx.stroke();
    ctx.restore();
  } else if (isCinemaBars) {
    const barH = Math.round(H * (isPortrait ? 0.14 : 0.11));
    ctx.fillStyle = '#05070D';
    ctx.fillRect(0, 0, W, barH);
    ctx.fillRect(0, H - barH, W, barH);
  }

  // Typography metrics
  const isCentered =
    opts.template === 'bold_center' ||
    isFramedCard ||
    isTopBanner ||
    isBottomBanner ||
    isMagazine ||
    isCinemaBars ||
    ((isSplit || isSplitRight) && !isLandscape);
  const isRightAligned = (isSpotlightRight || isSplitRight) && isLandscape;
  const sideStripePad = isSideStripe ? Math.round(W * (isLandscape ? 0.042 : 0.055)) : 0;
  const cornerExtraPad = isCornerFrame ? Math.round(minSide * 0.045) : 0;
  const textXBase = isCentered
    ? W / 2
    : isRightAligned
      ? W - padX
      : padX + sideStripePad + cornerExtraPad;
  const textAlign: CanvasTextAlign = isCentered ? 'center' : isRightAligned ? 'right' : 'left';
  const maxTextW =
    (isSplit || isSplitRight || isDiagonal) && isLandscape
      ? W * 0.46
      : isCentered
        ? W - padX * (isFramedCard ? 3.2 : 2)
        : isLandscape
          ? W * 0.56 - sideStripePad
          : W - padX * 2 - sideStripePad - cornerExtraPad * 2;

  const baseFontSize = Math.round(
    isLandscape
      ? minSide *
          (opts.template === 'bold_center' || isCinemaBars
            ? 0.16
            : isTopBanner || isBottomBanner
              ? 0.125
              : 0.14)
      : isSquare
        ? minSide * 0.11
        : minSide * 0.115
  );
  const fontSize = Math.max(18, Math.round(baseFontSize * (opts.headlineSizePct / 100)));
  const lineHeight = fontSize * 1.07;
  const baseSubFontSize = Math.max(16, Math.round(baseFontSize * 0.34));
  const subFontSize = Math.max(10, Math.round(baseSubFontSize * (opts.subtextSizePct / 100)));
  const subLineHeight = subFontSize * 1.28;

  ctx.font = `800 ${fontSize}px ${opts.fontFamily}`;
  const headlineText = opts.headline.trim() || 'VIDEO TITLE';
  const clampedLines = wrapTextLines(
    ctx,
    headlineText,
    maxTextW,
    isTopBanner || isBottomBanner ? 2 : isPortrait ? 4 : 3
  );
  const headlineW = Math.max(
    60,
    ...clampedLines.map((l) => ctx.measureText(l).width)
  );
  const headlineH = clampedLines.length * lineHeight;

  ctx.font = `600 ${subFontSize}px "Plus Jakarta Sans", sans-serif`;
  const safeSub = opts.subtext.trim();
  const subLines = safeSub ? wrapTextLines(ctx, safeSub, maxTextW, 2) : [];
  const subW = subLines.length > 0 ? Math.max(40, ...subLines.map((l) => ctx.measureText(l).width)) : 0;
  const subH = subLines.length * subLineHeight;
  const subGap = subLines.length > 0 ? Math.round(minSide * 0.028) : 0;

  const kickerFontPx = Math.max(10, Math.round(minSide * 0.032 * (opts.kickerSizePct / 100)));
  const kickerH = Math.round(kickerFontPx * 1.94);
  const kickerGap = Math.round(minSide * 0.036);
  const safeKicker = opts.kicker.trim().toUpperCase();
  ctx.font = `700 ${kickerFontPx}px "Plus Jakarta Sans", sans-serif`;
  const kickerW = safeKicker ? ctx.measureText(safeKicker).width + kickerH * 1.1 : 0;

  const stackKickerWithHeadline = !isMagazine;
  const blockH =
    (safeKicker && stackKickerWithHeadline ? kickerH + kickerGap : 0) +
    headlineH +
    (subLines.length > 0 ? subGap + subH : 0);

  let blockTopY: number;
  if (opts.template === 'bold_center' || isFramedCard || isCinemaBars) {
    blockTopY = (H - blockH) / 2 - (preset.safeBottomPct ? H * 0.04 : 0);
  } else if (isTopBanner) {
    const bandH = H * (isPortrait ? 0.4 : 0.42);
    blockTopY = Math.max(Math.round(H * 0.04), (bandH - blockH) / 2);
  } else if (isBottomBanner) {
    const bandH = H * (isPortrait ? 0.38 : 0.4);
    const bandY = H - bandH;
    blockTopY = bandY + Math.max(Math.round(H * 0.03), (bandH - blockH) / 2);
  } else if (isSplit && !isLandscape) {
    blockTopY =
      H * (isPortrait ? 0.57 : 0.59) +
      Math.max(0, (H - safeBottomOffset - H * 0.57 - blockH) / 2);
  } else if (isSplitRight && !isLandscape) {
    const topBandH = H * (isPortrait ? 0.42 : 0.4);
    blockTopY = Math.max(Math.round(H * 0.04), (topBandH - blockH) / 2);
  } else if (isDiagonal && !isLandscape) {
    blockTopY = H - safeBottomOffset - blockH - Math.round(minSide * 0.06);
  } else if (
    opts.template === 'editorial_dark' ||
    isCornerFrame ||
    isMagazine ||
    (!isLandscape && (opts.template === 'spotlight_left' || isSpotlightRight || isSideStripe))
  ) {
    blockTopY =
      H -
      safeBottomOffset -
      blockH -
      Math.round(minSide * (isCornerFrame ? 0.095 : 0.05));
  } else {
    blockTopY = (H - blockH) / 2;
  }

  const groupOffX = opts.offsets.group.dx * W;
  const groupOffY = opts.offsets.group.dy * H;

  const kickOffX = groupOffX + opts.offsets.kicker.dx * W;
  const kickOffY = groupOffY + opts.offsets.kicker.dy * H;

  const headOffX = groupOffX + opts.offsets.headline.dx * W;
  const headOffY = groupOffY + opts.offsets.headline.dy * H;

  const subOffX = groupOffX + opts.offsets.subtext.dx * W;
  const subOffY = groupOffY + opts.offsets.subtext.dy * H;

  // Floating glass card background moves with group offset when used
  if (isFramedCard) {
    const cardPadX = Math.round(minSide * 0.055);
    const cardPadY = Math.round(minSide * 0.048);
    const cardContentW = Math.min(maxTextW, Math.max(kickerW, headlineW, subW));
    const cardW = cardContentW + cardPadX * 2;
    const cardH = blockH + cardPadY * 2;
    const cardX = textXBase + groupOffX - cardW / 2;
    const cardY = blockTopY + groupOffY - cardPadY;
    ctx.save();
    ctx.fillStyle = 'rgba(11,17,32,0.82)';
    ctx.strokeStyle = hexToRgba(opts.accentColor, 0.72);
    ctx.lineWidth = Math.max(3, Math.round(minSide * 0.005));
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, Math.round(minSide * 0.032));
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const safeFontColor = /^#[0-9a-fA-F]{6}$/.test(opts.fontColor) ? opts.fontColor : '#FFFFFF';
  const fontShadow =
    getContrastTextColor(safeFontColor) === '#0F172A'
      ? 'rgba(0,0,0,0.52)'
      : 'rgba(255,255,255,0.28)';

  let kickerBox: NormBox | null = null;
  if (safeKicker) {
    ctx.font = `700 ${kickerFontPx}px "Plus Jakarta Sans", sans-serif`;
    const kxBase = isCentered ? textXBase - kickerW / 2 : isRightAligned ? textXBase - kickerW : textXBase;
    const kx = kxBase + kickOffX;
    const ky = (isMagazine ? Math.round(H * (isPortrait ? 0.08 : 0.075)) : blockTopY) + kickOffY;
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.roundRect(kx, ky, kickerW, kickerH, Math.max(6, Math.round(kickerH * 0.16)));
    ctx.fill();
    ctx.fillStyle = getContrastTextColor(opts.accentColor);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(safeKicker, kx + kickerW / 2, ky + kickerH / 2 + 1);
    kickerBox = { x: kx / W, y: ky / H, w: kickerW / W, h: kickerH / H };
  }

  // Headline
  const headlineTop =
    blockTopY + (safeKicker && stackKickerWithHeadline ? kickerH + kickerGap : 0) + headOffY;
  const textStartY = headlineTop + lineHeight / 2;
  const headX = textXBase + headOffX;
  ctx.font = `800 ${fontSize}px ${opts.fontFamily}`;
  ctx.textAlign = textAlign;
  ctx.textBaseline = 'middle';
  clampedLines.forEach((l, i) => {
    const ly = textStartY + i * lineHeight;
    ctx.fillStyle = fontShadow;
    ctx.fillText(l, headX + 4, ly + 5);
    ctx.fillStyle = safeFontColor;
    ctx.fillText(l, headX, ly);
  });
  const headLeftPx = isCentered ? headX - headlineW / 2 : isRightAligned ? headX - headlineW : headX;
  const headlineBox: NormBox = {
    x: headLeftPx / W,
    y: headlineTop / H,
    w: headlineW / W,
    h: headlineH / H,
  };

  // Subtext
  let subtextBox: NormBox | null = null;
  if (subLines.length > 0) {
    const subTop =
      blockTopY +
      (safeKicker && stackKickerWithHeadline ? kickerH + kickerGap : 0) +
      headlineH +
      subGap +
      subOffY;
    const subStartY = subTop + subLineHeight / 2;
    const subX = textXBase + subOffX;
    ctx.font = `600 ${subFontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = textAlign;
    ctx.textBaseline = 'middle';
    subLines.forEach((l, i) => {
      const sy = subStartY + i * subLineHeight;
      ctx.fillStyle = fontShadow;
      ctx.fillText(l, subX + 2, sy + 3);
      ctx.fillStyle = hexToRgba(safeFontColor, 0.88);
      ctx.fillText(l, subX, sy);
    });
    const subLeftPx = isCentered ? subX - subW / 2 : isRightAligned ? subX - subW : subX;
    subtextBox = {
      x: subLeftPx / W,
      y: subTop / H,
      w: subW / W,
      h: subH / H,
    };
  }

  // Bottom accent strip (skipped for top_banner, bottom_banner, cinema_bars, corner_badge)
  if (!isTopBanner && !isBottomBanner && !isCinemaBars && !isCornerFrame) {
    const barH = Math.max(10, Math.round(H * 0.012));
    ctx.fillStyle = opts.accentColor;
    ctx.fillRect(0, H - barH, W, barH);
  }

  return {
    kicker: kickerBox,
    headline: headlineBox,
    subtext: subtextBox,
    group: unionBoxes([kickerBox, headlineBox, subtextBox]),
  };
}

function pointInBox(nx: number, ny: number, box: NormBox | null, pad = 0.015): boolean {
  if (!box) return false;
  return (
    nx >= box.x - pad &&
    nx <= box.x + box.w + pad &&
    ny >= box.y - pad &&
    ny <= box.y + box.h + pad
  );
}

interface PackCardProps {
  preset: ThumbPlatformPreset;
  imageEl: HTMLImageElement | null;
  styleOpts: RenderStyleOpts;
  selected: boolean;
  exportFormat: ThumbnailExportFormat;
  busy: boolean;
  onSelect: () => void;
  onDownload: (preset: ThumbPlatformPreset, canvas: HTMLCanvasElement) => void;
}

function PlatformPackCard({
  preset,
  imageEl,
  styleOpts,
  selected,
  exportFormat,
  busy,
  onSelect,
  onDownload,
}: PackCardProps) {
  const cardCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!cardCanvasRef.current) return;
    renderThumbnailToCanvas(cardCanvasRef.current, preset, imageEl, styleOpts);
  }, [preset, imageEl, styleOpts]);

  const isPortrait = preset.height > preset.width;
  const fmtMeta =
    THUMBNAIL_FORMAT_OPTIONS.find((f) => f.id === exportFormat) ?? THUMBNAIL_FORMAT_OPTIONS[0];

  return (
    <div
      className={`rounded-xl border bg-white overflow-hidden flex flex-col transition-all ${
        selected
          ? 'border-blue-600 ring-2 ring-blue-500/20 shadow-xs'
          : 'border-slate-200/90 hover:border-slate-300'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="w-full bg-slate-950 p-3 flex items-center justify-center aspect-[4/3] cursor-pointer"
        title={`Edit ${preset.platform} thumbnail on main stage`}
      >
        <canvas
          ref={cardCanvasRef}
          width={preset.width}
          height={preset.height}
          className={`rounded-md shadow-md ${isPortrait ? 'h-full w-auto max-w-full' : 'w-full h-auto max-h-full'}`}
        />
      </button>
      <div className="p-3 space-y-2 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
              style={{ backgroundColor: preset.accentDot }}
            />
            <span className="text-xs font-semibold text-slate-900 truncate">{preset.platform}</span>
          </div>
          <span className="text-[10.5px] font-mono tabular-nums text-slate-400 shrink-0">
            {preset.ratioLabel}
          </span>
        </div>
        <p className="text-[10.5px] text-slate-500 truncate">
          {preset.format} · {preset.width} × {preset.height}
        </p>
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={onSelect}
            className={`flex-1 py-1.5 px-2 text-[11px] font-semibold rounded-md border cursor-pointer transition-colors ${
              selected
                ? 'bg-blue-50 border-blue-200 text-blue-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {selected ? 'Editing' : 'Edit'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (cardCanvasRef.current) onDownload(preset, cardCanvasRef.current);
            }}
            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-semibold rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white cursor-pointer transition-colors"
          >
            <Download className="w-3 h-3" />
            {fmtMeta.label}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ThumbnailStudioView({ reels, activeReelId }: ThumbnailStudioViewProps) {
  const [selectedReelId, setSelectedReelId] = useState(activeReelId || reels[0]?.id || '');
  const selectedReel = useMemo(
    () => reels.find((r) => r.id === selectedReelId) ?? reels[0] ?? null,
    [reels, selectedReelId]
  );

  const [platformId, setPlatformId] = useState<ThumbPlatformId>('youtube');
  const activePreset = useMemo(
    () => PLATFORM_PRESETS.find((p) => p.id === platformId) ?? PLATFORM_PRESETS[0],
    [platformId]
  );

  const [exportFormat, setExportFormat] = useState<ThumbnailExportFormat>('png');
  const [template, setTemplate] = useState<ThumbTemplate>('split_impact');
  const [kicker, setKicker] = useState('NEW EPISODE');
  const [headline, setHeadline] = useState(
    selectedReel ? selectedReel.title.split(' ').slice(0, 4).join(' ').toUpperCase() : 'SHIP WITH CLARITY'
  );
  const [subtext, setSubtext] = useState('');
  const [fontFamily, setFontFamily] = useState('"Anton", sans-serif');
  const [accentColor, setAccentColor] = useState('#2563EB');
  const [fontColor, setFontColor] = useState('#FFFFFF');
  const [kickerSizePct, setKickerSizePct] = useState(100);
  const [headlineSizePct, setHeadlineSizePct] = useState(100);
  const [subtextSizePct, setSubtextSizePct] = useState(100);
  const [brightness, setBrightness] = useState(95);
  const [contrast, setContrast] = useState(112);
  const [vignette, setVignette] = useState(55);
  const [rightPanelHeight, setRightPanelHeight] = useState<number>(readInitialRightPanelHeight);
  const [isResizingPanel, setIsResizingPanel] = useState(false);
  const panelResizeRef = useRef<{ pointerId: number; startY: number; startHeight: number } | null>(
    null
  );

  // Drag & drop text and background positioning
  const [offsets, setOffsets] = useState<TextOffsets>(ZERO_OFFSETS);
  const [bgOffset, setBgOffset] = useState<NormalizedOffset>({ dx: 0, dy: 0 });
  const [bgScale, setBgScale] = useState(100);
  const [gradient, setGradient] = useState<GradientConfig>(DEFAULT_GRADIENT_CONFIG);
  const [dragTarget, setDragTarget] = useState<DragTarget>('group');
  const [selectedBox, setSelectedBox] = useState<NormBox | null>(null);
  const [isDraggingStage, setIsDraggingStage] = useState(false);
  const [hoveredText, setHoveredText] = useState(false);
  const [hoveredStage, setHoveredStage] = useState(false);

  const renderedBoxesRef = useRef<RenderedTextBoxes>({
    kicker: null,
    headline: null,
    subtext: null,
    group: null,
  });
  const stageDragRef = useRef<{
    pointerId: number;
    target: DragTarget;
    startNx: number;
    startNy: number;
    baseDx: number;
    baseDy: number;
  } | null>(null);

  const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
  const [candidateFrames, setCandidateFrames] = useState<ExtractedTimelineFrame[]>([]);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [bestFrameId, setBestFrameId] = useState<string | null>(null);
  const [isAnalyzingFrames, setIsAnalyzingFrames] = useState(false);

  const [suggestions, setSuggestions] = useState<ConceptSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const [error, setError] = useState('');
  const [loadedBgImage, setLoadedBgImage] = useState<HTMLImageElement | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedReel) return;
    setHeadline(selectedReel.title.split(' ').slice(0, 4).join(' ').toUpperCase());
    setSubtext('');
    setCustomImageUrl(null);
    setCandidateFrames([]);
    setSelectedFrameId(null);
    setBestFrameId(null);
    setExportNotice('');
    setError('');
    setOffsets(ZERO_OFFSETS);
    setBgOffset({ dx: 0, dy: 0 });
    setBgScale(100);
  }, [selectedReel?.id]);

  const activeFrame = useMemo(
    () => (selectedFrameId ? candidateFrames.find((f) => f.id === selectedFrameId) ?? null : null),
    [candidateFrames, selectedFrameId]
  );

  const bgUrl =
    customImageUrl ||
    activeFrame?.dataUrl ||
    activeFrame?.imageUrl ||
    selectedReel?.thumbnailUrl ||
    '';

  const styleOpts = useMemo<RenderStyleOpts>(
    () => ({
      template,
      kicker,
      headline,
      subtext,
      fontFamily,
      accentColor,
      fontColor,
      kickerSizePct,
      headlineSizePct,
      subtextSizePct,
      brightness,
      contrast,
      vignette,
      offsets,
      bgOffset,
      bgScale,
      gradient,
    }),
    [
      template,
      kicker,
      headline,
      subtext,
      fontFamily,
      accentColor,
      fontColor,
      kickerSizePct,
      headlineSizePct,
      subtextSizePct,
      brightness,
      contrast,
      vignette,
      offsets,
      bgOffset,
      bgScale,
      gradient,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    if (!bgUrl) {
      setLoadedBgImage(null);
      return;
    }
    void loadCanvasImage(bgUrl).then((img) => {
      if (!cancelled) setLoadedBgImage(img);
    });
    return () => {
      cancelled = true;
    };
  }, [bgUrl]);

  // Render active platform on main stage canvas and keep hit-test boxes fresh
  useEffect(() => {
    if (!canvasRef.current) return;
    const boxes = renderThumbnailToCanvas(canvasRef.current, activePreset, loadedBgImage, styleOpts);
    renderedBoxesRef.current = boxes;
    setSelectedBox(dragTarget === 'bg' ? null : boxes[dragTarget] ?? boxes.group);
  }, [activePreset, loadedBgImage, styleOpts, dragTarget]);

  const toNormalizedPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { nx: 0.5, ny: 0.5 };
    return {
      nx: (e.clientX - rect.left) / rect.width,
      ny: (e.clientY - rect.top) / rect.height,
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const { nx, ny } = toNormalizedPoint(e);
    const boxes = renderedBoxesRef.current;

    let hitTarget: DragTarget = dragTarget;
    if (dragTarget === 'bg') {
      hitTarget = 'bg';
    } else if (pointInBox(nx, ny, boxes.kicker) && dragTarget !== 'group') {
      hitTarget = 'kicker';
    } else if (pointInBox(nx, ny, boxes.subtext) && dragTarget !== 'group') {
      hitTarget = 'subtext';
    } else if (pointInBox(nx, ny, boxes.headline) && dragTarget !== 'group') {
      hitTarget = 'headline';
    } else if (pointInBox(nx, ny, boxes.group, 0.025)) {
      hitTarget = dragTarget;
    } else if (loadedBgImage) {
      hitTarget = 'bg';
    }

    setDragTarget(hitTarget);
    setSelectedBox(hitTarget === 'bg' ? null : boxes[hitTarget] ?? boxes.group);
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingStage(true);
    stageDragRef.current = {
      pointerId: e.pointerId,
      target: hitTarget,
      startNx: nx,
      startNy: ny,
      baseDx: hitTarget === 'bg' ? bgOffset.dx : offsets[hitTarget].dx,
      baseDy: hitTarget === 'bg' ? bgOffset.dy : offsets[hitTarget].dy,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { nx, ny } = toNormalizedPoint(e);
    const drag = stageDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) {
      const boxes = renderedBoxesRef.current;
      setHoveredStage(true);
      setHoveredText(dragTarget !== 'bg' && pointInBox(nx, ny, boxes.group, 0.025));
      return;
    }
    if (drag.target === 'bg') {
      const nextDx = Math.max(-0.6, Math.min(0.6, drag.baseDx + (nx - drag.startNx)));
      const nextDy = Math.max(-0.6, Math.min(0.6, drag.baseDy + (ny - drag.startNy)));
      setBgOffset({ dx: nextDx, dy: nextDy });
      return;
    }
    const textTarget = drag.target;
    const nextDx = Math.max(-0.48, Math.min(0.48, drag.baseDx + (nx - drag.startNx)));
    const nextDy = Math.max(-0.48, Math.min(0.48, drag.baseDy + (ny - drag.startNy)));
    setOffsets((prev) => ({
      ...prev,
      [textTarget]: { dx: nextDx, dy: nextDy },
    }));
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stageDragRef.current || stageDragRef.current.pointerId !== e.pointerId) return;
    stageDragRef.current = null;
    setIsDraggingStage(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.04 : 0.012;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;
    e.preventDefault();
    if (dragTarget === 'bg') {
      setBgOffset((prev) => ({
        dx: Math.max(-0.6, Math.min(0.6, prev.dx + dx)),
        dy: Math.max(-0.6, Math.min(0.6, prev.dy + dy)),
      }));
      return;
    }
    setOffsets((prev) => ({
      ...prev,
      [dragTarget]: {
        dx: Math.max(-0.48, Math.min(0.48, prev[dragTarget].dx + dx)),
        dy: Math.max(-0.48, Math.min(0.48, prev[dragTarget].dy + dy)),
      },
    }));
  };

  const handleAutoSelectBestFrame = async () => {
    if (!selectedReel) return;
    setIsAnalyzingFrames(true);
    setError('');
    setExportNotice('');
    try {
      const videoSource = selectedReel.localVideoUrl || '';
      let frames: ExtractedTimelineFrame[] = [];

      if (videoSource) {
        frames = await extractCandidateFramesFromVideo(
          videoSource,
          selectedReel.startSec || 0,
          selectedReel.durationSec || 30,
          selectedReel,
          6
        );
      }

      if (frames.length === 0) {
        frames = buildFallbackCandidateFrames(selectedReel);
      }

      if (frames.length === 0 && bgUrl) {
        frames = [
          {
            id: 'current_cover',
            timeSec: selectedReel.startSec || 0,
            label: 'Cover',
            captionText: '',
            dataUrl: bgUrl.startsWith('data:') ? bgUrl : '',
            imageUrl: bgUrl.startsWith('http') ? bgUrl : undefined,
          },
        ];
      }

      if (frames.length === 0) {
        throw new Error('Attach source footage in Studio or upload a custom background photo.');
      }

      setCandidateFrames(frames);

      const res = await fetch('/api/ai/select-best-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: selectedReel.title,
          hook: selectedReel.hook,
          description: selectedReel.description,
          frames: frames.map((f) => ({
            id: f.id,
            timeSec: f.timeSec,
            captionText: f.captionText,
            dataUrl: f.dataUrl || undefined,
            imageUrl: f.imageUrl || undefined,
          })),
        }),
      });

      const data = (await res.json()) as {
        bestFrameId?: string;
        ranked?: Array<{ id: string; score: number; reason: string }>;
        creative?: ConceptSuggestion;
        error?: string;
      };

      if (!res.ok || !data.bestFrameId) {
        throw new Error(data.error || 'AI frame selection failed.');
      }

      const scoreMap = new Map((data.ranked || []).map((r) => [r.id, r]));
      const enriched = frames
        .map((f) => ({
          ...f,
          score: scoreMap.get(f.id)?.score,
          reason: scoreMap.get(f.id)?.reason,
        }))
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

      setCandidateFrames(enriched);
      setBestFrameId(data.bestFrameId);
      setSelectedFrameId(data.bestFrameId);
      setCustomImageUrl(null);

      if (data.creative) {
        setHeadline(data.creative.headline.toUpperCase());
        setKicker(data.creative.kicker.toUpperCase());
        if (typeof data.creative.subtext === 'string') {
          setSubtext(data.creative.subtext);
        }
        if (TEMPLATES.some((t) => t.id === data.creative?.template)) {
          setTemplate(data.creative.template as ThumbTemplate);
          setOffsets(ZERO_OFFSETS);
        }
        if (/^#[0-9a-fA-F]{6}$/.test(data.creative.accentColor)) {
          setAccentColor(data.creative.accentColor);
        }
      }

      const winner = enriched.find((f) => f.id === data.bestFrameId);
      setExportNotice(
        `AI picked the best frame (${winner?.label || 'Frame'}${winner?.score ? ` · ${winner.score}/100` : ''}) and generated all 7 platform thumbnails.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto thumbnail generation failed.');
    } finally {
      setIsAnalyzingFrames(false);
    }
  };

  const handleSuggestCopy = async () => {
    if (!selectedReel) return;
    setIsSuggesting(true);
    setError('');
    try {
      const res = await fetch('/api/ai/thumbnail-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: selectedReel.title,
          hook: selectedReel.hook,
          description: selectedReel.description,
        }),
      });
      const data = (await res.json()) as { concepts?: ConceptSuggestion[]; error?: string };
      if (!res.ok || !data.concepts) {
        throw new Error(data.error || 'Could not generate headline ideas.');
      }
      setSuggestions(data.concepts.slice(0, 3));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suggestion failed.');
    } finally {
      setIsSuggesting(false);
    }
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomImageUrl(url);
    setSelectedFrameId(null);
    setBgOffset({ dx: 0, dy: 0 });
    setBgScale(100);
    setDragTarget('bg');
  };

  const handleDownloadFromCanvas = async (
    preset: ThumbPlatformPreset,
    targetCanvas: HTMLCanvasElement
  ) => {
    setIsExporting(true);
    setError('');
    setExportNotice('');
    try {
      const { blob, ext } = await exportCanvasAsFormat(
        targetCanvas,
        exportFormat,
        `${preset.platform} ${headline}`
      );
      const slug = (headline || 'thumbnail')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 32);
      const filename = `${slug}-${preset.id}-${preset.width}x${preset.height}.${ext}`;
      downloadBlobFile(blob, filename);
      setExportNotice(
        `Prepared ${preset.platform} thumbnail as ${ext.toUpperCase()} (${preset.width} × ${preset.height}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not export ${exportFormat.toUpperCase()}.`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadAllSeven = async () => {
    setIsExporting(true);
    setError('');
    setExportNotice('');
    try {
      const slug = (headline || 'thumbnail')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 28);
      const offscreen = document.createElement('canvas');
      for (const preset of PLATFORM_PRESETS) {
        renderThumbnailToCanvas(offscreen, preset, loadedBgImage, styleOpts);
        const { blob, ext } = await exportCanvasAsFormat(
          offscreen,
          exportFormat,
          `${preset.platform} ${headline}`
        );
        downloadBlobFile(blob, `${slug}-${preset.id}-${preset.width}x${preset.height}.${ext}`);
      }
      setExportNotice(
        `All 7 platform thumbnails prepared in ${exportFormat.toUpperCase()} in the download tray.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch thumbnail export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const activeFormatMeta =
    THUMBNAIL_FORMAT_OPTIONS.find((f) => f.id === exportFormat) ?? THUMBNAIL_FORMAT_OPTIONS[0];
  const isPortraitStage = activePreset.height > activePreset.width;
  const isSquareStage = activePreset.height === activePreset.width;
  const movedAny = hasAnyCustomOffset(offsets);
  const movedBg = Math.abs(bgOffset.dx) > 0.001 || Math.abs(bgOffset.dy) > 0.001 || bgScale !== 100;

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            AI Auto Thumbnails
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Pick a layout, drag text directly on the cover, and export for all 7 platforms in PNG, JPEG, GIF, WebP, or EPS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isAnalyzingFrames || !selectedReel}
            onClick={() => void handleAutoSelectBestFrame()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer shadow-xs transition-colors"
          >
            {isAnalyzingFrames ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {isAnalyzingFrames ? 'Analyzing frames...' : 'AI pick best frame'}
          </button>

          <button
            type="button"
            disabled={isSuggesting || !selectedReel}
            onClick={handleSuggestCopy}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200/90 rounded-lg hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Sparkles className="w-4 h-4 text-blue-600" />
            {isSuggesting ? 'Drafting...' : 'Headline ideas'}
          </button>

          <div className="flex items-center gap-1.5 bg-white border border-slate-200/90 rounded-lg p-1">
            <label htmlFor="thumb-export-format" className="sr-only">Download format</label>
            <select
              id="thumb-export-format"
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as ThumbnailExportFormat)}
              className="px-2 py-1 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-md cursor-pointer focus:outline-none"
            >
              {THUMBNAIL_FORMAT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} (.{f.ext})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                if (canvasRef.current) void handleDownloadFromCanvas(activePreset, canvasRef.current);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors"
            >
              {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Download {activeFormatMeta.label}
            </button>
          </div>
        </div>
      </div>

      {/* Platform Selector Strip (All 7 Platforms) */}
      <div className="flex flex-wrap items-center gap-2">
        {PLATFORM_PRESETS.map((preset) => {
          const selected = preset.id === platformId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setPlatformId(preset.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap border ${
                selected
                  ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50 font-medium'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0 border border-black/15"
                style={{ backgroundColor: preset.accentDot }}
              />
              <span>{preset.platform}</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  selected ? 'text-slate-300' : 'text-slate-400'
                }`}
              >
                {preset.ratioLabel}
              </span>
            </button>
          );
        })}
      </div>

      {error && <p className="text-sm text-red-600 font-medium">{error}</p>}
      {!error && exportNotice && <p className="text-sm text-emerald-700 font-medium">{exportNotice}</p>}

      {/* AI Scanned Timeline Candidate Frames Strip */}
      {candidateFrames.length > 0 && (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">AI-scored timeline frames</h2>
              <p className="text-xs text-slate-500">
                Ranked for facial clarity, contrast, and scroll-stopping curiosity. Click any frame to use it.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {candidateFrames.map((frame) => {
              const isSelected = selectedFrameId === frame.id;
              const isWinner = bestFrameId === frame.id;
              const previewSrc = frame.dataUrl || resolveCanvasSafeImageUrl(frame.imageUrl || '');
              return (
                <button
                  key={frame.id}
                  type="button"
                  onClick={() => {
                    setSelectedFrameId(frame.id);
                    setCustomImageUrl(null);
                  }}
                  className={`rounded-xl border overflow-hidden text-left transition-all cursor-pointer flex flex-col ${
                    isSelected
                      ? 'border-blue-600 ring-2 ring-blue-500/25 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="relative aspect-video bg-slate-900 overflow-hidden">
                    {previewSrc && (
                      <img src={previewSrc} alt={`Frame at ${frame.label}`} className="w-full h-full object-cover" />
                    )}
                    {isWinner && (
                      <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-[9.5px] font-bold text-white shadow-xs">
                        <Check className="w-2.5 h-2.5" />
                        Best pick
                      </span>
                    )}
                    {typeof frame.score === 'number' && (
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[10px] font-bold text-white">
                        {frame.score}/100
                      </span>
                    )}
                  </div>
                  <div className="p-2 space-y-0.5">
                    <span className="text-[11px] font-semibold font-mono text-slate-800">{frame.label}</span>
                    {frame.reason && (
                      <p className="text-[10px] text-slate-500 line-clamp-2 leading-snug">{frame.reason}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {suggestions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {suggestions.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setHeadline(item.headline.toUpperCase());
                setKicker(item.kicker.toUpperCase());
                if (typeof item.subtext === 'string') setSubtext(item.subtext);
                if (TEMPLATES.some((t) => t.id === item.template)) {
                  setTemplate(item.template as ThumbTemplate);
                  setOffsets(ZERO_OFFSETS);
                }
                if (/^#[0-9a-fA-F]{6}$/.test(item.accentColor)) {
                  setAccentColor(item.accentColor);
                }
              }}
              className="text-left p-4 bg-white border border-slate-200/90 rounded-xl hover:border-blue-500 hover:shadow-xs transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-slate-500">{item.kicker}</span>
                <span
                  className="w-4 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: /^#[0-9a-fA-F]{6}$/.test(item.accentColor) ? item.accentColor : '#2563EB',
                  }}
                />
              </div>
              <p className="text-base font-bold text-slate-900 mt-1.5 group-hover:text-blue-700 transition-colors">
                {item.headline}
              </p>
              {item.subtext && (
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">{item.subtext}</p>
              )}
              <span className="text-xs font-medium text-blue-600 mt-2 inline-block">Apply concept</span>
            </button>
          ))}
        </div>
      )}

      {/* Main Stage + Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 screening-stage rounded-2xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.55)] ring-1 ring-white/[0.06] space-y-4">
          <div className="flex flex-wrap items-center justify-between text-xs gap-2">
            <span className="font-semibold text-white">
              {activePreset.platform} {activePreset.format} · {activePreset.ratioLabel}
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              {activePreset.width} × {activePreset.height} · {activeFormatMeta.label} ({activeFormatMeta.note})
            </span>
          </div>

          <div className="flex items-center justify-center py-2">
            <div
              role="application"
              tabIndex={0}
              aria-label="Drag text or background image to reposition on thumbnail"
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerEnd}
              onPointerCancel={handleStagePointerEnd}
              onPointerLeave={() => {
                setHoveredText(false);
                setHoveredStage(false);
              }}
              onKeyDown={handleStageKeyDown}
              className={`relative select-none touch-none rounded-xl overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                isDraggingStage
                  ? 'cursor-grabbing'
                  : hoveredText || dragTarget === 'bg'
                    ? 'cursor-move'
                    : 'cursor-grab'
              } ${
                isPortraitStage
                  ? 'w-full max-w-[330px]'
                  : isSquareStage
                    ? 'w-full max-w-[480px]'
                    : 'w-full'
              }`}
            >
              <canvas
                ref={canvasRef}
                width={activePreset.width}
                height={activePreset.height}
                className="w-full h-auto bg-slate-950 block shadow-[0_24px_50px_-14px_rgba(0,0,0,0.7)] ring-1 ring-white/10"
              />
              {/* Non-exported DOM selection ring showing active draggable text */}
              {selectedBox && dragTarget !== 'bg' && (isDraggingStage || hoveredText) && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute rounded-lg border-2 ${
                    isDraggingStage
                      ? 'border-blue-400 bg-blue-500/10'
                      : 'border-dashed border-white/80'
                  }`}
                  style={{
                    left: `${Math.max(0, selectedBox.x * 100 - 1.5)}%`,
                    top: `${Math.max(0, selectedBox.y * 100 - 1.5)}%`,
                    width: `${Math.min(100, selectedBox.w * 100 + 3)}%`,
                    height: `${Math.min(100, selectedBox.h * 100 + 3)}%`,
                  }}
                >
                  <span className="absolute -top-5 left-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-600 text-[9px] font-semibold text-white whitespace-nowrap shadow-xs">
                    <Move className="w-2.5 h-2.5" />
                    {dragTarget === 'group'
                      ? 'Drag all text'
                      : dragTarget === 'kicker'
                        ? 'Drag kicker'
                        : dragTarget === 'headline'
                          ? 'Drag headline'
                          : 'Drag sub text'}
                  </span>
                </div>
              )}
              {/* Non-exported hint when dragging background */}
              {dragTarget === 'bg' && loadedBgImage && (isDraggingStage || hoveredStage) && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-950/85 border border-white/20 text-[10px] font-semibold text-white shadow-sm"
                >
                  <ImageIcon className="w-3 h-3 text-blue-400" />
                  {isDraggingStage ? 'Moving background photo...' : 'Drag to position background photo'}
                </span>
              )}
            </div>
          </div>

          {/* Drag Layer Selector + Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-slate-300 mr-1">
                <Move className="w-3.5 h-3.5 text-blue-400" />
                Drag target:
              </span>
              {(
                [
                  { id: 'group', label: 'All text' },
                  { id: 'kicker', label: 'Kicker' },
                  { id: 'headline', label: 'Headline' },
                  { id: 'subtext', label: 'Sub text' },
                  { id: 'bg', label: 'Background' },
                ] as const
              ).map((item) => {
                const active = dragTarget === item.id;
                const disabled =
                  (item.id === 'kicker' && !kicker.trim()) ||
                  (item.id === 'subtext' && !subtext.trim()) ||
                  (item.id === 'bg' && !loadedBgImage);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setDragTarget(item.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {movedAny || movedBg ? (
              <div className="flex items-center gap-1.5">
                {movedAny && (
                  <button
                    type="button"
                    onClick={() => setOffsets(ZERO_OFFSETS)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset text
                  </button>
                )}
                {movedBg && (
                  <button
                    type="button"
                    onClick={() => {
                      setBgOffset({ dx: 0, dy: 0 });
                      setBgScale(100);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset photo
                  </button>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-slate-400">
                Drag text or empty background area · Arrow keys nudge
              </span>
            )}
          </div>
        </section>

        {/* Relocated below Thumbnail: Gradient Overlay & Image Adjustments */}
        <section className="xl:col-span-8 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Gradient Overlay */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-900 block">Gradient overlay</span>
                  <span className="text-[11px] text-slate-500">Color fade on any edge of the cover</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={gradient.enabled}
                  onClick={() => setGradient((prev) => ({ ...prev, enabled: !prev.enabled }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
                    gradient.enabled ? 'bg-blue-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                      gradient.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {gradient.enabled && (
                <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-medium text-slate-600">Gradient color</span>
                      <span className="text-[10.5px] font-mono uppercase text-slate-400">
                        {gradient.color}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {GRADIENT_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Gradient ${hex}`}
                          onClick={() => setGradient((prev) => ({ ...prev, color: hex }))}
                          className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                            gradient.color.toUpperCase() === hex.toUpperCase()
                              ? 'border-slate-900 ring-2 ring-blue-200 scale-105'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <label
                        title="Pick custom gradient color"
                        className="relative w-6 h-6 rounded-full border border-dashed border-slate-400 overflow-hidden cursor-pointer flex items-center justify-center bg-white hover:border-blue-500"
                      >
                        <span className="text-[10px] font-bold text-slate-600">+</span>
                        <input
                          type="color"
                          aria-label="Custom gradient color"
                          value={/^#[0-9a-fA-F]{6}$/.test(gradient.color) ? gradient.color : '#0B1120'}
                          onChange={(e) => setGradient((prev) => ({ ...prev, color: e.target.value }))}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-slate-600 mb-1.5">Position</span>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-200/70">
                      {GRADIENT_POSITION_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setGradient((prev) => ({ ...prev, position: opt.id }))}
                          className={`py-1.5 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                            gradient.position === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Gradient style</span>
                    <select
                      value={gradient.style}
                      onChange={(e) =>
                        setGradient((prev) => ({
                          ...prev,
                          style: e.target.value as GradientConfig['style'],
                        }))
                      }
                      className="mt-1 w-full px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-900 cursor-pointer"
                    >
                      {GRADIENT_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block">
                      <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                        <span>Height</span>
                        <span className="font-mono tabular-nums">{Math.round(gradient.height)}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={gradient.height}
                        onChange={(e) =>
                          setGradient((prev) => ({ ...prev, height: Number(e.target.value) }))
                        }
                        className="w-full accent-blue-600"
                      />
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                        <span>Width</span>
                        <span className="font-mono tabular-nums">{Math.round(gradient.width)}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={gradient.width}
                        onChange={(e) =>
                          setGradient((prev) => ({ ...prev, width: Number(e.target.value) }))
                        }
                        className="w-full accent-blue-600"
                      />
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                        <span>Opacity</span>
                        <span className="font-mono tabular-nums">{Math.round(gradient.opacity)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={gradient.opacity}
                        onChange={(e) =>
                          setGradient((prev) => ({ ...prev, opacity: Number(e.target.value) }))
                        }
                        className="w-full accent-blue-600"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Image Adjustments: Brightness, Contrast, Edge vignette */}
            <div className="space-y-3 md:border-l md:border-slate-100 md:pl-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-900 block">Image adjustments</span>
                  <span className="text-[11px] text-slate-500">Brightness, contrast & edge vignette</span>
                </div>
                {(brightness !== 95 || contrast !== 112 || vignette !== 55) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBrightness(95);
                      setContrast(112);
                      setVignette(55);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}
              </div>
              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <label className="block">
                  <div className="flex justify-between text-xs text-slate-600 mb-1">
                    <span>Brightness</span>
                    <span className="font-mono tabular-nums">{brightness}%</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={135}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between text-xs text-slate-600 mb-1">
                    <span>Contrast</span>
                    <span className="font-mono tabular-nums">{contrast}%</span>
                  </div>
                  <input
                    type="range"
                    min={80}
                    max={150}
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between text-xs text-slate-600 mb-1">
                    <span>Edge vignette</span>
                    <span className="font-mono tabular-nums">{vignette}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={90}
                    value={vignette}
                    onChange={(e) => setVignette(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>
              </div>
            </div>
          </div>
        </section>

        {/* Right Controls Panel (user-resizable height via bottom drag handle) */}
        <section
          style={{ ['--thumb-panel-h' as string]: `${rightPanelHeight}px` }}
          className="xl:col-span-4 xl:col-start-9 xl:row-start-1 xl:row-span-2 bg-white border border-slate-200/90 rounded-2xl flex flex-col shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:h-[var(--thumb-panel-h)] overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
          {reels.length > 0 && (
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Source reel</span>
              <select
                value={selectedReel?.id || ''}
                onChange={(e) => setSelectedReelId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              >
                {reels.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="space-y-2.5">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleUploadImage}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {customImageUrl ? 'Replace custom background photo' : 'Upload custom background photo'}
            </button>
            {loadedBgImage && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Background zoom & position
                  </span>
                  {movedBg && (
                    <button
                      type="button"
                      onClick={() => {
                        setBgOffset({ dx: 0, dy: 0 });
                        setBgScale(100);
                      }}
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  )}
                </div>
                <label className="block">
                  <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                    <span>Zoom</span>
                    <span className="font-mono tabular-nums">{bgScale}%</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={250}
                    value={bgScale}
                    onChange={(e) => setBgScale(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] text-slate-500">
                    Drag empty preview area to reposition photo
                  </span>
                  <button
                    type="button"
                    onClick={() => setDragTarget(dragTarget === 'bg' ? 'group' : 'bg')}
                    className={`px-2 py-1 rounded-md text-[10.5px] font-semibold shrink-0 cursor-pointer border transition-colors ${
                      dragTarget === 'bg'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {dragTarget === 'bg' ? 'Dragging photo' : 'Move photo'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 1. Layout Options (14 layouts in dropdown) */}
          <label className="block">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-800">Layout</span>
              <span className="text-[11px] text-slate-400">{TEMPLATES.length} layouts</span>
            </div>
            <select
              value={template}
              onChange={(e) => {
                setTemplate(e.target.value as ThumbTemplate);
                setOffsets(ZERO_OFFSETS);
              }}
              className="w-full px-3 py-2 text-sm font-medium border border-slate-200 rounded-lg bg-white text-slate-900 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          {/* 2. Kicker badge + Font size */}
          <div className="space-y-1.5">
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Kicker badge</span>
              <input
                type="text"
                value={kicker}
                onChange={(e) => setKicker(e.target.value.slice(0, 28))}
                placeholder="e.g. NEW EPISODE"
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </label>
            <label className="block">
              <div className="flex items-center justify-between text-[11px] text-slate-500 mb-0.5">
                <span>Kicker font size</span>
                <span className="flex items-center gap-1.5">
                  <span className="font-mono tabular-nums text-slate-700">
                    {Math.max(
                      10,
                      Math.round(
                        Math.min(activePreset.width, activePreset.height) *
                          0.032 *
                          (kickerSizePct / 100)
                      )
                    )}px · {kickerSizePct}%
                  </span>
                  {kickerSizePct !== 100 && (
                    <button
                      type="button"
                      onClick={() => setKickerSizePct(100)}
                      className="text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={180}
                value={kickerSizePct}
                onChange={(e) => setKickerSizePct(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
          </div>

          {/* 3. Headline text + Font size */}
          <div className="space-y-1.5">
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Headline text</span>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value.slice(0, 60))}
                placeholder="Short, punchy title"
                className="mt-1 w-full px-3 py-2 text-sm font-semibold border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </label>
            <label className="block">
              <div className="flex items-center justify-between text-[11px] text-slate-500 mb-0.5">
                <span>Headline font size</span>
                <span className="flex items-center gap-1.5">
                  <span className="font-mono tabular-nums text-slate-700">
                    {(() => {
                      const minS = Math.min(activePreset.width, activePreset.height);
                      const asp = activePreset.width / activePreset.height;
                      const base =
                        asp > 1.15
                          ? minS *
                            (template === 'bold_center' || template === 'cinema_bars'
                              ? 0.16
                              : template === 'top_banner' || template === 'bottom_banner'
                                ? 0.125
                                : 0.14)
                          : asp >= 0.9
                            ? minS * 0.11
                            : minS * 0.115;
                      return Math.max(18, Math.round(base * (headlineSizePct / 100)));
                    })()}px · {headlineSizePct}%
                  </span>
                  {headlineSizePct !== 100 && (
                    <button
                      type="button"
                      onClick={() => setHeadlineSizePct(100)}
                      className="text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={170}
                value={headlineSizePct}
                onChange={(e) => setHeadlineSizePct(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
          </div>

          {/* 4. Sub text + Font size */}
          <div className="space-y-1.5">
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Sub text</span>
              <input
                type="text"
                value={subtext}
                onChange={(e) => setSubtext(e.target.value.slice(0, 90))}
                placeholder="Optional supporting line below headline"
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              />
            </label>
            <label className="block">
              <div className="flex items-center justify-between text-[11px] text-slate-500 mb-0.5">
                <span>Sub text font size</span>
                <span className="flex items-center gap-1.5">
                  <span className="font-mono tabular-nums text-slate-700">
                    {(() => {
                      const minS = Math.min(activePreset.width, activePreset.height);
                      const asp = activePreset.width / activePreset.height;
                      const base =
                        asp > 1.15
                          ? minS *
                            (template === 'bold_center' || template === 'cinema_bars'
                              ? 0.16
                              : template === 'top_banner' || template === 'bottom_banner'
                                ? 0.125
                                : 0.14)
                          : asp >= 0.9
                            ? minS * 0.11
                            : minS * 0.115;
                      return Math.max(10, Math.round(Math.max(16, base * 0.34) * (subtextSizePct / 100)));
                    })()}px · {subtextSizePct}%
                  </span>
                  {subtextSizePct !== 100 && (
                    <button
                      type="button"
                      onClick={() => setSubtextSizePct(100)}
                      className="text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={180}
                value={subtextSizePct}
                onChange={(e) => setSubtextSizePct(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-600">Headline font</span>
            <select
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value)}
              style={{ fontFamily }}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 cursor-pointer"
            >
              {CAPTION_FONT_OPTIONS.map((f) => (
                <option key={f.label} value={f.value} style={{ fontFamily: f.value }}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          {/* Accent color with swatches + custom color picker */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-600">Accent color</span>
              <span className="text-[11px] font-mono uppercase text-slate-400">{accentColor}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Accent ${hex}`}
                  onClick={() => setAccentColor(hex)}
                  className={`w-7 h-7 rounded-full border cursor-pointer transition-transform ${
                    accentColor.toUpperCase() === hex.toUpperCase()
                      ? 'border-slate-900 ring-2 ring-blue-200 scale-105'
                      : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <label
                title="Pick custom accent color"
                className="relative w-7 h-7 rounded-full border border-dashed border-slate-400 overflow-hidden cursor-pointer flex items-center justify-center bg-slate-50 hover:border-blue-500"
              >
                <span className="text-[10px] font-bold text-slate-600">+</span>
                <input
                  type="color"
                  aria-label="Custom accent color"
                  value={/^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#2563EB'}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Font color with swatches + custom color picker */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-600">Font color</span>
              <span className="text-[11px] font-mono uppercase text-slate-400">{fontColor}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {FONT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Font color ${hex}`}
                  onClick={() => setFontColor(hex)}
                  className={`w-7 h-7 rounded-full border cursor-pointer transition-transform ${
                    fontColor.toUpperCase() === hex.toUpperCase()
                      ? 'border-slate-900 ring-2 ring-blue-200 scale-105'
                      : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <label
                title="Pick custom font color"
                className="relative w-7 h-7 rounded-full border border-dashed border-slate-400 overflow-hidden cursor-pointer flex items-center justify-center bg-slate-50 hover:border-blue-500"
              >
                <span className="text-[10px] font-bold text-slate-600">+</span>
                <input
                  type="color"
                  aria-label="Custom font color"
                  value={/^#[0-9a-fA-F]{6}$/.test(fontColor) ? fontColor : '#FFFFFF'}
                  onChange={(e) => setFontColor(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </label>
            </div>
          </div>

          </div>

          {/* Bottom Drag Handle to resize right panel height (desktop) */}
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="horizontal"
            aria-label="Drag to resize right panel height"
            title="Drag vertically to resize panel height (double-click to reset)"
            onDoubleClick={() => {
              setRightPanelHeight(DEFAULT_RIGHT_PANEL_HEIGHT);
              try {
                window.localStorage.setItem(RIGHT_PANEL_HEIGHT_KEY, String(DEFAULT_RIGHT_PANEL_HEIGHT));
              } catch {
                // ignore
              }
            }}
            onKeyDown={(e) => {
              let next = rightPanelHeight;
              if (e.key === 'ArrowUp') next = Math.max(MIN_RIGHT_PANEL_HEIGHT, rightPanelHeight - 24);
              else if (e.key === 'ArrowDown') next = Math.min(MAX_RIGHT_PANEL_HEIGHT, rightPanelHeight + 24);
              else return;
              e.preventDefault();
              setRightPanelHeight(next);
              try {
                window.localStorage.setItem(RIGHT_PANEL_HEIGHT_KEY, String(next));
              } catch {
                // ignore
              }
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setIsResizingPanel(true);
              panelResizeRef.current = {
                pointerId: e.pointerId,
                startY: e.clientY,
                startHeight: rightPanelHeight,
              };
            }}
            onPointerMove={(e) => {
              const drag = panelResizeRef.current;
              if (!drag || drag.pointerId !== e.pointerId) return;
              const next = Math.max(
                MIN_RIGHT_PANEL_HEIGHT,
                Math.min(MAX_RIGHT_PANEL_HEIGHT, Math.round(drag.startHeight + (e.clientY - drag.startY)))
              );
              setRightPanelHeight(next);
            }}
            onPointerUp={(e) => {
              const drag = panelResizeRef.current;
              if (!drag || drag.pointerId !== e.pointerId) return;
              panelResizeRef.current = null;
              setIsResizingPanel(false);
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              const finalHeight = Math.max(
                MIN_RIGHT_PANEL_HEIGHT,
                Math.min(MAX_RIGHT_PANEL_HEIGHT, Math.round(drag.startHeight + (e.clientY - drag.startY)))
              );
              setRightPanelHeight(finalHeight);
              try {
                window.localStorage.setItem(RIGHT_PANEL_HEIGHT_KEY, String(finalHeight));
              } catch {
                // ignore
              }
            }}
            onPointerCancel={(e) => {
              if (!panelResizeRef.current || panelResizeRef.current.pointerId !== e.pointerId) return;
              panelResizeRef.current = null;
              setIsResizingPanel(false);
            }}
            className={`hidden xl:flex shrink-0 items-center justify-center gap-1.5 h-6 border-t select-none touch-none cursor-ns-resize transition-colors ${
              isResizingPanel
                ? 'bg-blue-50 border-blue-300 text-blue-700'
                : 'bg-slate-50/80 border-slate-200/80 text-slate-400 hover:bg-slate-100 hover:text-slate-600'
            }`}
          >
            <GripHorizontal className="w-4 h-4" />
            <span className="text-[10px] font-medium">
              {isResizingPanel ? `${rightPanelHeight}px` : 'Drag to resize height'}
            </span>
          </div>
        </section>
      </div>

      {/* Generated 7-Platform Thumbnail Pack Grid */}
      <section className="space-y-4 pt-2 border-t border-slate-200/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              All 7 platform thumbnails
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live previews tailored for YouTube, Facebook, Instagram, Mojo, TikTok, Snapchat, and LinkedIn. Export format:{' '}
              <strong className="text-slate-800">
                {activeFormatMeta.label} (.{activeFormatMeta.ext})
              </strong>
              .
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200/80">
              {THUMBNAIL_FORMAT_OPTIONS.map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setExportFormat(fmt.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    exportFormat === fmt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleDownloadAllSeven()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export all 7 ({activeFormatMeta.label})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3.5">
          {PLATFORM_PRESETS.map((preset) => (
            <PlatformPackCard
              key={preset.id}
              preset={preset}
              imageEl={loadedBgImage}
              styleOpts={styleOpts}
              selected={preset.id === platformId}
              exportFormat={exportFormat}
              busy={isExporting}
              onSelect={() => setPlatformId(preset.id)}
              onDownload={(p, c) => void handleDownloadFromCanvas(p, c)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
