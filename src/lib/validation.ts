import type { CaptionSegment, CaptionStyle, ReelRecord, SocialPlatform } from '../types';

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_REGEX = /^\d{2}:\d{2}$/;
export const HEX_REGEX = /^#[0-9a-fA-F]{6}$/;

export const ALL_SOCIAL_PLATFORMS: SocialPlatform[] = [
  'facebook',
  'mojo',
  'instagram',
  'youtube',
  'tiktok',
  'linkedin',
  'snapchat',
];

const VALID_PLATFORMS: SocialPlatform[] = ALL_SOCIAL_PLATFORMS;

export function sanitizeId(input: string, fallbackPrefix = 'item'): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  if (cleaned.length > 0) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

const utf8Encoder = new TextEncoder();

export function utf8ByteLength(input: string): number {
  return utf8Encoder.encode(input).byteLength;
}

export function sanitizeText(input: string, maxLength: number): string {
  const trimmed = String(input ?? '').trim();
  if (maxLength <= 0 || trimmed.length === 0) return '';
  if (utf8ByteLength(trimmed) <= maxLength) return trimmed;
  let bytes = 0;
  let out = '';
  for (const ch of trimmed) {
    const chBytes = utf8Encoder.encode(ch).byteLength;
    if (bytes + chBytes > maxLength) break;
    out += ch;
    bytes += chBytes;
  }
  return out.trimEnd();
}

export function sanitizePlatforms(platforms: unknown): SocialPlatform[] {
  if (!Array.isArray(platforms)) return ['instagram'];
  const unique = Array.from(
    new Set(
      platforms.filter((p): p is SocialPlatform =>
        typeof p === 'string' && VALID_PLATFORMS.includes(p as SocialPlatform)
      )
    )
  ).slice(0, 7);
  return unique.length > 0 ? unique : ['instagram'];
}

export function sanitizeCaptionStyle(style: Partial<CaptionStyle>): CaptionStyle {
  const validAnimations = [
    'none',
    'pop',
    'slide_up',
    'slide_left',
    'bounce',
    'zoom_out',
    'blur_in',
    'flip',
    'glow',
    'shake',
    'wave',
    'typewriter',
    'karaoke',
    'fade',
  ];
  const validRatios = ['9:16', '16:9', '1:1', '4:5'];
  const validAudio = ['off', 'studio_voice', 'podcast_warm', 'crisp_broadcast', 'noisy_room'];

  const safe = style && typeof style === 'object' ? style : {};
  const hasHorizontalOffset =
    typeof safe.horizontalOffset === 'number' && Number.isFinite(safe.horizontalOffset);
  const hasMaxWidthPct =
    typeof safe.maxWidthPct === 'number' && Number.isFinite(safe.maxWidthPct);

  const validPresets = [
    'clean_box',
    'box_highlight',
    'highlight_active',
    'bold_outline',
    'outline_highlight',
    'minimal_shadow',
    'neon_glow',
    'frosted_glass',
    'accent_box',
    'cinema_strip',
  ] as const;

  return {
    fontFamily: sanitizeText(safe.fontFamily || '"Bebas Neue", sans-serif', 60) || '"Bebas Neue", sans-serif',
    fontSize: clampNumber(Number(safe.fontSize ?? 32), 14, 56),
    placement:
      safe.placement === 'top' || safe.placement === 'center' || safe.placement === 'bottom'
        ? safe.placement
        : 'bottom',
    verticalOffset: clampNumber(Number(safe.verticalOffset ?? 76), 5, 95),
    ...(hasHorizontalOffset
      ? { horizontalOffset: clampNumber(safe.horizontalOffset as number, 5, 95) }
      : {}),
    ...(hasMaxWidthPct
      ? { maxWidthPct: clampNumber(safe.maxWidthPct as number, 20, 100) }
      : {}),
    alignment:
      safe.alignment === 'left' || safe.alignment === 'center' || safe.alignment === 'right'
        ? safe.alignment
        : 'center',
    preset:
      safe.preset && (validPresets as readonly string[]).includes(safe.preset)
        ? safe.preset
        : 'highlight_active',
    textColor: HEX_REGEX.test(safe.textColor || '') ? String(safe.textColor) : '#FFFFFF',
    accentColor: HEX_REGEX.test(safe.accentColor || '') ? String(safe.accentColor) : '#3B82F6',
    animation:
      safe.animation && validAnimations.includes(safe.animation)
        ? safe.animation
        : 'pop',
    aspectRatio:
      safe.aspectRatio && validRatios.includes(safe.aspectRatio)
        ? safe.aspectRatio
        : '9:16',
    fitMode: safe.fitMode === 'contain_blur' ? 'contain_blur' : 'cover',
    focalX: clampNumber(Number(safe.focalX ?? 50), 0, 100),
    focalY: clampNumber(Number(safe.focalY ?? 45), 0, 100),
    videoScale: clampNumber(Number(safe.videoScale ?? 100), 50, 300),
    brandWatermark: sanitizeText(safe.brandWatermark || '', 60),
    audioPreset:
      safe.audioPreset && validAudio.includes(safe.audioPreset)
        ? safe.audioPreset
        : 'studio_voice',
    ...(typeof safe.gradientEnabled === 'boolean'
      ? { gradientEnabled: safe.gradientEnabled }
      : {}),
    ...(typeof safe.gradientColor === 'string' && HEX_REGEX.test(safe.gradientColor)
      ? { gradientColor: safe.gradientColor }
      : {}),
    ...(safe.gradientPosition === 'top' ||
    safe.gradientPosition === 'bottom' ||
    safe.gradientPosition === 'left' ||
    safe.gradientPosition === 'right'
      ? { gradientPosition: safe.gradientPosition }
      : {}),
    ...(safe.gradientStyle === 'linear' ||
    safe.gradientStyle === 'soft' ||
    safe.gradientStyle === 'intense' ||
    safe.gradientStyle === 'radial' ||
    safe.gradientStyle === 'bar'
      ? { gradientStyle: safe.gradientStyle }
      : {}),
    ...(typeof safe.gradientHeight === 'number' && Number.isFinite(safe.gradientHeight)
      ? { gradientHeight: clampNumber(safe.gradientHeight, 10, 100) }
      : {}),
    ...(typeof safe.gradientWidth === 'number' && Number.isFinite(safe.gradientWidth)
      ? { gradientWidth: clampNumber(safe.gradientWidth, 10, 100) }
      : {}),
    ...(typeof safe.gradientOpacity === 'number' && Number.isFinite(safe.gradientOpacity)
      ? { gradientOpacity: clampNumber(safe.gradientOpacity, 0, 100) }
      : {}),
  };
}

export function sanitizeCaptions(captions: CaptionSegment[], maxDuration: number): CaptionSegment[] {
  return captions
    .slice(0, 40)
    .map((seg, idx) => {
      const start = clampNumber(Number(seg.startSec ?? idx * 3), 0, Math.max(0.5, maxDuration));
      const end = clampNumber(
        Number(seg.endSec ?? start + 3),
        start + 0.4,
        Math.max(start + 0.5, maxDuration + 1)
      );
      return {
        startSec: Number(start.toFixed(1)),
        endSec: Number(end.toFixed(1)),
        text: sanitizeText(seg.text, 240) || '...',
        emphasisWord: sanitizeText(seg.emphasisWord, 40),
      };
    });
}

export function sanitizeDate(dateStr: string): string {
  if (DATE_REGEX.test(dateStr)) return dateStr;
  return new Date().toISOString().slice(0, 10);
}

export function sanitizeTime(timeStr: string): string {
  if (TIME_REGEX.test(timeStr)) return timeStr;
  return '12:00';
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseTimecodeToSeconds(input: string): number | null {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const val = Number(raw);
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : null;
  }
  const parts = raw.split(':').map((p) => p.trim());
  if (parts.length === 2 || parts.length === 3) {
    const nums = parts.map((p) => Number(p));
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      return Math.round(nums[0] * 60 + nums[1]);
    }
    return Math.round(nums[0] * 3600 + nums[1] * 60 + nums[2]);
  }
  return null;
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.round(value));
}

export function buildSrtContent(reel: ReelRecord): string {
  const toSrtTime = (sec: number) => {
    const clamped = Math.max(0, sec);
    const h = Math.floor(clamped / 3600);
    const m = Math.floor((clamped % 3600) / 60);
    const s = Math.floor(clamped % 60);
    const ms = Math.floor((clamped - Math.floor(clamped)) * 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  return reel.captions
    .map(
      (seg, index) =>
        `${index + 1}\n${toSrtTime(seg.startSec)} --> ${toSrtTime(seg.endSec)}\n${seg.text}\n`
    )
    .join('\n');
}
