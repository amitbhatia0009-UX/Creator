export type GradientPosition = 'top' | 'bottom' | 'left' | 'right';

export type GradientStyle = 'linear' | 'soft' | 'intense' | 'radial' | 'bar';

export interface GradientConfig {
  enabled: boolean;
  color: string;
  position: GradientPosition;
  style: GradientStyle;
  height: number; // 10 - 100 (%)
  width: number; // 10 - 100 (%)
  opacity: number; // 0 - 100 (%)
}

export const DEFAULT_GRADIENT_CONFIG: GradientConfig = {
  enabled: false,
  color: '#0B1120',
  position: 'bottom',
  style: 'linear',
  height: 55,
  width: 100,
  opacity: 80,
};

export const GRADIENT_POSITION_OPTIONS: Array<{ id: GradientPosition; label: string }> = [
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

export const GRADIENT_STYLE_OPTIONS: Array<{ id: GradientStyle; label: string }> = [
  { id: 'linear', label: 'Linear fade' },
  { id: 'soft', label: 'Soft glow' },
  { id: 'intense', label: 'Intense fade' },
  { id: 'radial', label: 'Radial spotlight' },
  { id: 'bar', label: 'Solid bar' },
];

export const GRADIENT_SWATCHES = [
  '#0B1120',
  '#000000',
  '#1E3A8A',
  '#7C3AED',
  '#DC2626',
  '#065F46',
  '#D97706',
  '#FFFFFF',
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampPct(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function hexToRgba(hex: string, alpha: number): string {
  const safeHex = HEX_COLOR_RE.test(hex) ? hex : '#0B1120';
  const clean = safeHex.slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r},${g},${b},${clamped.toFixed(3)})`;
}

export function extractGradientConfig(source?: {
  gradientEnabled?: boolean;
  gradientColor?: string;
  gradientPosition?: GradientPosition;
  gradientStyle?: GradientStyle;
  gradientHeight?: number;
  gradientWidth?: number;
  gradientOpacity?: number;
}): GradientConfig {
  const s = source ?? {};
  const validPos =
    s.gradientPosition === 'top' ||
    s.gradientPosition === 'bottom' ||
    s.gradientPosition === 'left' ||
    s.gradientPosition === 'right'
      ? s.gradientPosition
      : DEFAULT_GRADIENT_CONFIG.position;
  const validStyle =
    s.gradientStyle === 'linear' ||
    s.gradientStyle === 'soft' ||
    s.gradientStyle === 'intense' ||
    s.gradientStyle === 'radial' ||
    s.gradientStyle === 'bar'
      ? s.gradientStyle
      : DEFAULT_GRADIENT_CONFIG.style;
  return {
    enabled: Boolean(s.gradientEnabled),
    color: HEX_COLOR_RE.test(s.gradientColor || '')
      ? String(s.gradientColor)
      : DEFAULT_GRADIENT_CONFIG.color,
    position: validPos,
    style: validStyle,
    height: clampPct(s.gradientHeight, 10, 100, DEFAULT_GRADIENT_CONFIG.height),
    width: clampPct(s.gradientWidth, 10, 100, DEFAULT_GRADIENT_CONFIG.width),
    opacity: clampPct(s.gradientOpacity, 0, 100, DEFAULT_GRADIENT_CONFIG.opacity),
  };
}

interface BoxRectPct {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export function computeGradientBoxPct(
  position: GradientPosition,
  widthPct: number,
  heightPct: number
): BoxRectPct {
  const wPct = Math.max(10, Math.min(100, widthPct));
  const hPct = Math.max(10, Math.min(100, heightPct));
  if (position === 'top') {
    return { xPct: (100 - wPct) / 2, yPct: 0, wPct, hPct };
  }
  if (position === 'left') {
    return { xPct: 0, yPct: (100 - hPct) / 2, wPct, hPct };
  }
  if (position === 'right') {
    return { xPct: 100 - wPct, yPct: (100 - hPct) / 2, wPct, hPct };
  }
  // bottom
  return { xPct: (100 - wPct) / 2, yPct: 100 - hPct, wPct, hPct };
}

function getLinearDirectionCss(position: GradientPosition): string {
  switch (position) {
    case 'top':
      return 'to bottom';
    case 'left':
      return 'to right';
    case 'right':
      return 'to left';
    case 'bottom':
    default:
      return 'to top';
  }
}

function getRadialOriginCss(position: GradientPosition): string {
  switch (position) {
    case 'top':
      return '50% 0%';
    case 'left':
      return '0% 50%';
    case 'right':
      return '100% 50%';
    case 'bottom':
    default:
      return '50% 100%';
  }
}

export function computeGradientCss(cfg: GradientConfig): {
  left: string;
  top: string;
  width: string;
  height: string;
  background: string;
} {
  const box = computeGradientBoxPct(cfg.position, cfg.width, cfg.height);
  const a = Math.max(0, Math.min(1, cfg.opacity / 100));
  const cSolid = hexToRgba(cfg.color, a);
  const cMid = hexToRgba(cfg.color, a * 0.58);
  const cSoft = hexToRgba(cfg.color, a * 0.34);
  const cZero = hexToRgba(cfg.color, 0);

  let background: string;
  if (cfg.style === 'bar') {
    background = cSolid;
  } else if (cfg.style === 'radial') {
    const origin = getRadialOriginCss(cfg.position);
    background = `radial-gradient(ellipse 95% 95% at ${origin}, ${cSolid} 0%, ${cMid} 48%, ${cZero} 100%)`;
  } else if (cfg.style === 'soft') {
    const dir = getLinearDirectionCss(cfg.position);
    background = `linear-gradient(${dir}, ${cSolid} 0%, ${cSoft} 52%, ${cZero} 100%)`;
  } else if (cfg.style === 'intense') {
    const dir = getLinearDirectionCss(cfg.position);
    background = `linear-gradient(${dir}, ${cSolid} 0%, ${hexToRgba(cfg.color, a * 0.9)} 45%, ${cSoft} 78%, ${cZero} 100%)`;
  } else {
    const dir = getLinearDirectionCss(cfg.position);
    background = `linear-gradient(${dir}, ${cSolid} 0%, ${cMid} 52%, ${cZero} 100%)`;
  }

  return {
    left: `${box.xPct}%`,
    top: `${box.yPct}%`,
    width: `${box.wPct}%`,
    height: `${box.hPct}%`,
    background,
  };
}

export function drawGradientOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cfg: GradientConfig
): void {
  if (!cfg.enabled || cfg.opacity <= 0) return;

  const box = computeGradientBoxPct(cfg.position, cfg.width, cfg.height);
  const bx = (box.xPct / 100) * W;
  const by = (box.yPct / 100) * H;
  const bw = (box.wPct / 100) * W;
  const bh = (box.hPct / 100) * H;
  const a = Math.max(0, Math.min(1, cfg.opacity / 100));

  ctx.save();
  if (cfg.style === 'bar') {
    ctx.fillStyle = hexToRgba(cfg.color, a);
    ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
    return;
  }

  if (cfg.style === 'radial') {
    const ox =
      cfg.position === 'left' ? bx : cfg.position === 'right' ? bx + bw : bx + bw / 2;
    const oy =
      cfg.position === 'top' ? by : cfg.position === 'bottom' ? by + bh : by + bh / 2;
    const rx = Math.max(1, cfg.position === 'left' || cfg.position === 'right' ? bw : bw * 0.68);
    const ry = Math.max(1, cfg.position === 'top' || cfg.position === 'bottom' ? bh : bh * 0.68);
    const rMax = Math.max(rx, ry);
    ctx.beginPath();
    ctx.rect(bx, by, bw, bh);
    ctx.clip();
    ctx.translate(ox, oy);
    ctx.scale(rx / rMax, ry / rMax);
    const rad = ctx.createRadialGradient(0, 0, 0, 0, 0, rMax);
    rad.addColorStop(0, hexToRgba(cfg.color, a));
    rad.addColorStop(0.48, hexToRgba(cfg.color, a * 0.58));
    rad.addColorStop(1, hexToRgba(cfg.color, 0));
    ctx.fillStyle = rad;
    ctx.fillRect(-rMax * 2, -rMax * 2, rMax * 4, rMax * 4);
    ctx.restore();
    return;
  }

  let x0 = bx;
  let y0 = by;
  let x1 = bx;
  let y1 = by;
  if (cfg.position === 'top') {
    x0 = bx;
    y0 = by;
    x1 = bx;
    y1 = by + bh;
  } else if (cfg.position === 'left') {
    x0 = bx;
    y0 = by;
    x1 = bx + bw;
    y1 = by;
  } else if (cfg.position === 'right') {
    x0 = bx + bw;
    y0 = by;
    x1 = bx;
    y1 = by;
  } else {
    x0 = bx;
    y0 = by + bh;
    x1 = bx;
    y1 = by;
  }

  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  if (cfg.style === 'soft') {
    grad.addColorStop(0, hexToRgba(cfg.color, a));
    grad.addColorStop(0.52, hexToRgba(cfg.color, a * 0.34));
    grad.addColorStop(1, hexToRgba(cfg.color, 0));
  } else if (cfg.style === 'intense') {
    grad.addColorStop(0, hexToRgba(cfg.color, a));
    grad.addColorStop(0.45, hexToRgba(cfg.color, a * 0.9));
    grad.addColorStop(0.78, hexToRgba(cfg.color, a * 0.34));
    grad.addColorStop(1, hexToRgba(cfg.color, 0));
  } else {
    grad.addColorStop(0, hexToRgba(cfg.color, a));
    grad.addColorStop(0.52, hexToRgba(cfg.color, a * 0.58));
    grad.addColorStop(1, hexToRgba(cfg.color, 0));
  }

  ctx.fillStyle = grad;
  ctx.fillRect(bx, by, bw, bh);
  ctx.restore();
}
