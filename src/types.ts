import type { GradientPosition, GradientStyle } from './lib/gradient';

export type { GradientPosition, GradientStyle };

export type SocialPlatform =
  | 'facebook'
  | 'mojo'
  | 'instagram'
  | 'youtube'
  | 'tiktok'
  | 'linkedin'
  | 'snapchat';

export type ReelStatus = 'draft' | 'pending_approval' | 'approved' | 'published';

export type CaptionPlacement = 'top' | 'center' | 'bottom';

export type CaptionAlignment = 'left' | 'center' | 'right';

export type CaptionPreset =
  | 'clean_box'
  | 'box_highlight'
  | 'highlight_active'
  | 'bold_outline'
  | 'outline_highlight'
  | 'minimal_shadow'
  | 'neon_glow'
  | 'frosted_glass'
  | 'accent_box'
  | 'cinema_strip';

export type CaptionAnimation =
  | 'none'
  | 'pop'
  | 'slide_up'
  | 'slide_left'
  | 'bounce'
  | 'zoom_out'
  | 'blur_in'
  | 'flip'
  | 'glow'
  | 'shake'
  | 'wave'
  | 'typewriter'
  | 'karaoke'
  | 'fade';

export type AspectRatioFormat = '9:16' | '16:9' | '1:1' | '4:5';

export type VideoFitMode = 'cover' | 'contain_blur';

export type AudioPreset =
  | 'off'
  | 'studio_voice'
  | 'podcast_warm'
  | 'crisp_broadcast'
  | 'noisy_room';

export type AppView =
  | 'studio'
  | 'downloads'
  | 'saved'
  | 'calendar'
  | 'approvals'
  | 'analytics'
  | 'thumbnails'
  | 'platforms';

export interface CaptionStyle {
  fontFamily: string;
  fontSize: number;
  placement: CaptionPlacement;
  verticalOffset: number; // 10 - 88 (%)
  horizontalOffset?: number; // 10 - 90 (%, default 50 = center)
  maxWidthPct?: number; // 28 - 94 (% of frame width)
  alignment: CaptionAlignment;
  preset: CaptionPreset;
  textColor: string;
  accentColor: string;
  animation?: CaptionAnimation;
  aspectRatio?: AspectRatioFormat;
  fitMode?: VideoFitMode;
  focalX?: number; // 0 - 100 (%)
  focalY?: number; // 0 - 100 (%)
  videoScale?: number; // 50 - 300 (%)
  brandWatermark?: string;
  audioPreset?: AudioPreset;
  gradientEnabled?: boolean;
  gradientColor?: string;
  gradientPosition?: GradientPosition;
  gradientStyle?: GradientStyle;
  gradientHeight?: number; // 10 - 100 (%)
  gradientWidth?: number; // 10 - 100 (%)
  gradientOpacity?: number; // 0 - 100 (%)
}

export interface BrandTemplate {
  id: string;
  ownerId: string;
  name: string;
  handle: string;
  captionStyle: CaptionStyle;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

export interface CaptionSegment {
  startSec: number;
  endSec: number;
  text: string;
  emphasisWord: string;
}

export interface LongVideoProject {
  id: string;
  ownerId: string;
  title: string;
  sourceType: 'upload' | 'sample' | 'transcript';
  durationSec: number;
  transcript: string;
  thumbnailUrl: string;
  reelCount: number;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
  localVideoUrl?: string;
  sourceIsAudio?: boolean;
  visualMediaUrl?: string;
  visualMediaType?: 'image' | 'video';
  visualMediaName?: string;
}

export interface ReelRecord {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  hook: string;
  description: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  thumbnailUrl: string;
  status: ReelStatus;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:MM
  platforms: SocialPlatform[];
  approvalGranted: boolean;
  reviewNote: string;
  captionStyle: CaptionStyle;
  captions: CaptionSegment[];
  views: number;
  likes: number;
  comments: number;
  shares: number;
  watchRate: number; // 0-100 percentage
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
  localVideoUrl?: string;
  sourceIsAudio?: boolean;
  visualMediaUrl?: string;
  visualMediaType?: 'image' | 'video';
  visualMediaName?: string;
  dubbedAudioUrl?: string; // Client-only object/data URL for dubbed voiceover preview
  dubbedLanguage?: string;
}

export interface PlatformConnection {
  id: string;
  ownerId: string;
  platform: SocialPlatform;
  handle: string;
  connected: boolean;
  requireApproval: boolean;
  defaultHashtags: string;
  updatedAt?: string | number | null;
}

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email: string;
  photoURL?: string;
}

export const CAPTION_FONT_OPTIONS: Array<{
  label: string;
  value: string;
  sample: string;
  description: string;
}> = [
  { label: 'Bebas Neue', value: '"Bebas Neue", sans-serif', sample: 'IMPACT', description: 'Condensed broadcast' },
  { label: 'Plus Jakarta', value: '"Plus Jakarta Sans", sans-serif', sample: 'Studio', description: 'Clean modern sans' },
  { label: 'Anton', value: '"Anton", sans-serif', sample: 'BOLD', description: 'Heavy headline punch' },
  { label: 'Montserrat', value: '"Montserrat", sans-serif', sample: 'VIRAL', description: 'Punchy creator standard' },
  { label: 'Poppins', value: '"Poppins", sans-serif', sample: 'Fresh', description: 'Friendly rounded sans' },
  { label: 'Inter', value: '"Inter", sans-serif', sample: 'Crisp', description: 'Minimal high-legibility' },
  { label: 'Archivo Black', value: '"Archivo Black", sans-serif', sample: 'HEAVY', description: 'Ultra-bold block' },
  { label: 'Barlow Cond.', value: '"Barlow Condensed", sans-serif', sample: 'REELS', description: 'Tight vertical lines' },
  { label: 'Space Grotesk', value: '"Space Grotesk", sans-serif', sample: 'Launch', description: 'Modern tech & SaaS' },
  { label: 'Oswald', value: '"Oswald", sans-serif', sample: 'SHARP', description: 'Tall creator standard' },
  { label: 'Syne', value: '"Syne", sans-serif', sample: 'Kinetic', description: 'Expressive geometric' },
  { label: 'Playfair Display', value: '"Playfair Display", serif', sample: 'Editorial', description: 'High-contrast serif' },
  { label: 'DM Serif Display', value: '"DM Serif Display", serif', sample: 'Cinema', description: 'Luxury story serif' },
  { label: 'Bangers', value: '"Bangers", cursive', sample: 'POW!', description: 'High-energy comic' },
  { label: 'Permanent Marker', value: '"Permanent Marker", cursive', sample: 'Note!', description: 'Hand-drawn highlight' },
  { label: 'JetBrains Mono', value: '"JetBrains Mono", monospace', sample: 'CODE', description: 'Technical mono' },
];

export const CAPTION_ANIMATION_OPTIONS: Array<{
  id: CaptionAnimation;
  label: string;
  description: string;
}> = [
  { id: 'none', label: 'Static', description: 'Instant clean cut' },
  { id: 'pop', label: 'Pop in', description: 'Snappy scale punch' },
  { id: 'slide_up', label: 'Slide up', description: 'Smooth upward lift' },
  { id: 'slide_left', label: 'Slide left', description: 'Fast side whip-in' },
  { id: 'bounce', label: 'Bounce', description: 'Energetic creator spring' },
  { id: 'zoom_out', label: 'Zoom out', description: 'Dramatic punch-down' },
  { id: 'blur_in', label: 'Blur focus', description: 'Cinematic rack focus' },
  { id: 'flip', label: 'Flip in', description: 'Crisp 3D tilt reveal' },
  { id: 'glow', label: 'Neon glow', description: 'Luminous active pulse' },
  { id: 'shake', label: 'Jitter pop', description: 'Hook energy shake' },
  { id: 'wave', label: 'Word wave', description: 'Rippling word bounce' },
  { id: 'karaoke', label: 'Karaoke', description: 'Word-by-word sweep' },
  { id: 'typewriter', label: 'Typewriter', description: 'Progressive reveal' },
  { id: 'fade', label: 'Fade', description: 'Calm editorial dissolve' },
];

export const ASPECT_RATIO_OPTIONS: Array<{
  id: AspectRatioFormat;
  label: string;
  platforms: string;
  width: number;
  height: number;
  cssRatio: string;
}> = [
  { id: '9:16', label: '9:16 Vertical', platforms: 'Reels · Shorts · TikTok', width: 720, height: 1280, cssRatio: '9 / 16' },
  { id: '4:5', label: '4:5 Portrait', platforms: 'Instagram · LinkedIn Feed', width: 720, height: 900, cssRatio: '4 / 5' },
  { id: '1:1', label: '1:1 Square', platforms: 'Feed · X · LinkedIn', width: 720, height: 720, cssRatio: '1 / 1' },
  { id: '16:9', label: '16:9 Landscape', platforms: 'YouTube · Web · Desktop', width: 1280, height: 720, cssRatio: '16 / 9' },
];

export const AUDIO_PRESET_OPTIONS: Array<{
  id: AudioPreset;
  label: string;
  description: string;
  highpassHz: number;
  presenceDb: number;
  warmthDb: number;
  thresholdDb: number;
  gainBoost: number;
}> = [
  { id: 'off', label: 'Original', description: 'Unprocessed raw mic audio', highpassHz: 0, presenceDb: 0, warmthDb: 0, thresholdDb: 0, gainBoost: 1 },
  { id: 'studio_voice', label: 'Studio voice', description: 'Removes rumble, adds clarity, evens volume', highpassHz: 85, presenceDb: 4.5, warmthDb: 1.5, thresholdDb: -22, gainBoost: 1.35 },
  { id: 'podcast_warm', label: 'Podcast warm', description: 'Fuller low-mids with smooth compression', highpassHz: 70, presenceDb: 2.5, warmthDb: 3.5, thresholdDb: -20, gainBoost: 1.3 },
  { id: 'crisp_broadcast', label: 'Crisp broadcast', description: 'High intelligibility for mobile speakers', highpassHz: 110, presenceDb: 6, warmthDb: 0, thresholdDb: -24, gainBoost: 1.45 },
  { id: 'noisy_room', label: 'Noisy room fix', description: 'Aggressive low-end cut & voice focus', highpassHz: 145, presenceDb: 5, warmthDb: -1, thresholdDb: -28, gainBoost: 1.4 },
];

export const DUB_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'pt-BR', label: 'Portuguese' },
  { code: 'ja-JP', label: 'Japanese' },
  { code: 'ar-SA', label: 'Arabic' },
];

export const DUB_VOICES: Array<{ id: string; label: string; tone: string }> = [
  { id: 'Kore', label: 'Kore', tone: 'Warm & articulate' },
  { id: 'Puck', label: 'Puck', tone: 'Energetic & bright' },
  { id: 'Charon', label: 'Charon', tone: 'Deep & calm' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Confident & crisp' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Light & conversational' },
];

export const PLATFORM_META: Record<
  SocialPlatform,
  { label: string; short: string; aspectNote: string; defaultHandle: string }
> = {
  facebook: {
    label: 'Facebook Reels',
    short: 'FB',
    aspectNote: '9:16 · up to 90s',
    defaultHandle: 'Cadence Studio',
  },
  mojo: {
    label: 'Mojo',
    short: 'MJ',
    aspectNote: '9:16 · up to 60s',
    defaultHandle: '@cadencestudio',
  },
  instagram: {
    label: 'Instagram Reels',
    short: 'IG',
    aspectNote: '9:16 · up to 90s',
    defaultHandle: '@cadencestudio',
  },
  youtube: {
    label: 'YouTube Shorts',
    short: 'YT',
    aspectNote: '9:16 · up to 60s',
    defaultHandle: '@ReelCreator',
  },
  tiktok: {
    label: 'TikTok',
    short: 'TT',
    aspectNote: '9:16 · up to 180s',
    defaultHandle: '@reelcreator',
  },
  linkedin: {
    label: 'LinkedIn Video',
    short: 'LI',
    aspectNote: '9:16 / 4:5 · native',
    defaultHandle: 'Cadence Studio',
  },
  snapchat: {
    label: 'Snapchat Spotlight',
    short: 'SC',
    aspectNote: '9:16 · up to 60s',
    defaultHandle: '@cadencestudio',
  },
};

export const STATUS_META: Record<
  ReelStatus,
  { label: string; textClass: string; dotColor: string }
> = {
  draft: {
    label: 'Draft',
    textClass: 'text-slate-600',
    dotColor: '#94A3B8',
  },
  pending_approval: {
    label: 'Pending approval',
    textClass: 'text-amber-700',
    dotColor: '#D97706',
  },
  approved: {
    label: 'Approved',
    textClass: 'text-blue-700',
    dotColor: '#2563EB',
  },
  published: {
    label: 'Published',
    textClass: 'text-emerald-700',
    dotColor: '#16A34A',
  },
};

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  fontFamily: '"Bebas Neue", sans-serif',
  fontSize: 32,
  placement: 'bottom',
  verticalOffset: 76,
  alignment: 'center',
  preset: 'highlight_active',
  textColor: '#FFFFFF',
  accentColor: '#3B82F6',
  animation: 'pop',
  aspectRatio: '9:16',
  fitMode: 'contain_blur',
  focalX: 50,
  focalY: 45,
  videoScale: 100,
  brandWatermark: '',
  audioPreset: 'studio_voice',
};

export const STARTER_BRAND_TEMPLATES: Omit<BrandTemplate, 'ownerId' | 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'tpl_editorial_minimal',
    name: 'Editorial minimal',
    handle: '@studio',
    captionStyle: {
      fontFamily: '"Playfair Display", serif',
      fontSize: 25,
      placement: 'bottom',
      verticalOffset: 78,
      alignment: 'center',
      preset: 'minimal_shadow',
      textColor: '#F8FAFC',
      accentColor: '#93C5FD',
      animation: 'fade',
      aspectRatio: '9:16',
      fitMode: 'cover',
      focalX: 50,
      focalY: 45,
      videoScale: 100,
      brandWatermark: '@studio',
      audioPreset: 'podcast_warm',
    },
  },
  {
    id: 'tpl_high_retention',
    name: 'High-retention bold',
    handle: '@reelcreator',
    captionStyle: {
      fontFamily: '"Anton", sans-serif',
      fontSize: 34,
      placement: 'center',
      verticalOffset: 62,
      alignment: 'center',
      preset: 'highlight_active',
      textColor: '#FFFFFF',
      accentColor: '#2563EB',
      animation: 'bounce',
      aspectRatio: '9:16',
      fitMode: 'cover',
      focalX: 50,
      focalY: 45,
      videoScale: 100,
      brandWatermark: '@reelcreator',
      audioPreset: 'crisp_broadcast',
    },
  },
  {
    id: 'tpl_linkedin_pro',
    name: 'LinkedIn executive',
    handle: 'Cadence Studio',
    captionStyle: {
      fontFamily: '"Plus Jakarta Sans", sans-serif',
      fontSize: 24,
      placement: 'bottom',
      verticalOffset: 76,
      alignment: 'left',
      preset: 'clean_box',
      textColor: '#FFFFFF',
      accentColor: '#2563EB',
      animation: 'slide_up',
      aspectRatio: '4:5',
      fitMode: 'cover',
      focalX: 50,
      focalY: 45,
      videoScale: 100,
      brandWatermark: 'Cadence Studio',
      audioPreset: 'studio_voice',
    },
  },
  {
    id: 'tpl_youtube_wide',
    name: 'YouTube landscape',
    handle: '@ReelCreator',
    captionStyle: {
      fontFamily: '"Oswald", sans-serif',
      fontSize: 26,
      placement: 'bottom',
      verticalOffset: 82,
      alignment: 'center',
      preset: 'bold_outline',
      textColor: '#FFFFFF',
      accentColor: '#D97706',
      animation: 'karaoke',
      aspectRatio: '16:9',
      fitMode: 'contain_blur',
      focalX: 50,
      focalY: 45,
      videoScale: 100,
      brandWatermark: '@ReelCreator',
      audioPreset: 'crisp_broadcast',
    },
  },
];
