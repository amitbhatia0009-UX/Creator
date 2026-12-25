import type { AspectRatioFormat, SocialPlatform } from '../types';

export interface SocialResizePreset {
  id: string;
  label: string;
  ratioLabel: string;
  width: number;
  height: number;
  aspectRatio: AspectRatioFormat;
  note: string;
}

export interface SocialPlatformResizeSpec {
  platform: SocialPlatform;
  name: string;
  short: string;
  brandBg: string;
  brandFg: string;
  presets: SocialResizePreset[];
}

export const SOCIAL_RESIZE_SPECS: SocialPlatformResizeSpec[] = [
  {
    platform: 'facebook',
    name: 'Facebook',
    short: 'FB',
    brandBg: '#1877F2',
    brandFg: '#FFFFFF',
    presets: [
      { id: 'fb_reel', label: 'Reel', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Full-screen vertical' },
      { id: 'fb_story', label: 'Story', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: '24h vertical story' },
      { id: 'fb_post_sq', label: 'Feed Post (Square)', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: 'Standard feed post' },
      { id: 'fb_post_port', label: 'Feed Post (Portrait)', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: 'Tall mobile feed' },
      { id: 'fb_post_land', label: 'Feed Post (Landscape)', ratioLabel: '16:9', width: 1920, height: 1080, aspectRatio: '16:9', note: 'Wide video & link post' },
      { id: 'fb_carousel_sq', label: 'Carousel (Square)', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: 'Multi-card square' },
      { id: 'fb_carousel_port', label: 'Carousel (Portrait)', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: 'Multi-card tall' },
      { id: 'fb_pin_vert', label: 'Vertical Post / Ad', ratioLabel: '2:3', width: 1000, height: 1500, aspectRatio: '4:5', note: 'Classic 2:3 vertical' },
      { id: 'fb_cover', label: 'Page Cover Video', ratioLabel: '16:9', width: 1640, height: 924, aspectRatio: '16:9', note: 'Header banner' },
    ],
  },
  {
    platform: 'instagram',
    name: 'Instagram',
    short: 'IG',
    brandBg: 'linear-gradient(135deg, #F58529 0%, #DD2A7B 50%, #8134AF 100%)',
    brandFg: '#FFFFFF',
    presets: [
      { id: 'ig_reel', label: 'Reel', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Full-screen vertical' },
      { id: 'ig_story', label: 'Story', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: '24h vertical story' },
      { id: 'ig_post_port', label: 'Feed Post (Portrait)', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: 'Max feed height' },
      { id: 'ig_post_sq', label: 'Feed Post (Square)', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: 'Classic grid square' },
      { id: 'ig_post_land', label: 'Feed Post (Landscape)', ratioLabel: '16:9', width: 1920, height: 1080, aspectRatio: '16:9', note: 'Wide video frame' },
      { id: 'ig_carousel_sq', label: 'Carousel (Square)', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: 'Swipeable square' },
      { id: 'ig_carousel_port', label: 'Carousel (Portrait)', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: 'Swipeable 4:5' },
      { id: 'ig_grid_vert', label: 'Profile Grid / Vertical', ratioLabel: '2:3', width: 1000, height: 1500, aspectRatio: '4:5', note: 'Tall vertical crop' },
    ],
  },
  {
    platform: 'youtube',
    name: 'YouTube',
    short: 'YT',
    brandBg: '#FF0000',
    brandFg: '#FFFFFF',
    presets: [
      { id: 'yt_short', label: 'YouTube Short', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Vertical Shorts feed' },
      { id: 'yt_video', label: 'Video (Full HD)', ratioLabel: '16:9', width: 1920, height: 1080, aspectRatio: '16:9', note: 'Standard widescreen' },
      { id: 'yt_thumb', label: 'Thumbnail', ratioLabel: '16:9', width: 1280, height: 720, aspectRatio: '16:9', note: 'HD video cover' },
      { id: 'yt_community_sq', label: 'Community Post', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: 'Square feed post' },
      { id: 'yt_community_port', label: 'Community Portrait', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: 'Mobile post' },
      { id: 'yt_vertical', label: 'Vertical Teaser', ratioLabel: '2:3', width: 1000, height: 1500, aspectRatio: '4:5', note: 'Tall promo clip' },
    ],
  },
  {
    platform: 'tiktok',
    name: 'TikTok',
    short: 'TT',
    brandBg: '#010101',
    brandFg: '#FFFFFF',
    presets: [
      { id: 'tt_video', label: 'TikTok Video', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Standard For You video' },
      { id: 'tt_carousel', label: 'Photo Carousel', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Full-screen slides' },
      { id: 'tt_feed_sq', label: 'Square Ad / Post', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: 'Compact feed unit' },
      { id: 'tt_feed_land', label: 'Landscape Video', ratioLabel: '16:9', width: 1920, height: 1080, aspectRatio: '16:9', note: 'Wide TikTok mode' },
      { id: 'tt_port', label: 'Portrait Post', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: '4:5 vertical' },
      { id: 'tt_vert_23', label: 'Tall Vertical', ratioLabel: '2:3', width: 1000, height: 1500, aspectRatio: '4:5', note: '2:3 story frame' },
    ],
  },
  {
    platform: 'mojo',
    name: 'Mojo',
    short: 'MJ',
    brandBg: 'linear-gradient(135deg, #FF7A18 0%, #FF3D54 100%)',
    brandFg: '#FFFFFF',
    presets: [
      { id: 'mj_reel', label: 'Mojo Short / Reel', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Full-screen Mojo clip' },
      { id: 'mj_story', label: 'Story Template', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Vertical story' },
      { id: 'mj_post_sq', label: 'Square Post', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: '1:1 creator post' },
      { id: 'mj_post_port', label: 'Portrait Post', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: '4:5 feed card' },
      { id: 'mj_post_23', label: 'Vertical Card', ratioLabel: '2:3', width: 1000, height: 1500, aspectRatio: '4:5', note: '2:3 promo frame' },
      { id: 'mj_land', label: 'Landscape Promo', ratioLabel: '16:9', width: 1920, height: 1080, aspectRatio: '16:9', note: 'Wide video' },
    ],
  },
  {
    platform: 'linkedin',
    name: 'LinkedIn',
    short: 'LI',
    brandBg: '#0A66C2',
    brandFg: '#FFFFFF',
    presets: [
      { id: 'li_video_land', label: 'Feed Video (Landscape)', ratioLabel: '16:9', width: 1920, height: 1080, aspectRatio: '16:9', note: 'Desktop & mobile' },
      { id: 'li_post_sq', label: 'Feed Post (Square)', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: 'Classic LinkedIn post' },
      { id: 'li_post_port', label: 'Feed Post (Portrait)', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: 'High mobile reach' },
      { id: 'li_video_vert', label: 'Vertical Video', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Mobile video feed' },
      { id: 'li_carousel', label: 'Carousel / Document', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: 'Swipeable PDF deck' },
      { id: 'li_carousel_sq', label: 'Carousel (Square)', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: 'Square slide deck' },
      { id: 'li_vert_23', label: 'Vertical Post', ratioLabel: '2:3', width: 1000, height: 1500, aspectRatio: '4:5', note: 'Tall editorial post' },
    ],
  },
  {
    platform: 'snapchat',
    name: 'Snapchat',
    short: 'SC',
    brandBg: '#FFFC00',
    brandFg: '#0F172A',
    presets: [
      { id: 'sc_spotlight', label: 'Spotlight', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Full-screen Spotlight' },
      { id: 'sc_story', label: 'Story / Snap', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Vertical Snap' },
      { id: 'sc_ad_vert', label: 'Single Image Ad', ratioLabel: '9:16', width: 1080, height: 1920, aspectRatio: '9:16', note: 'Full-bleed ad' },
      { id: 'sc_post_23', label: 'Vertical Card', ratioLabel: '2:3', width: 1000, height: 1500, aspectRatio: '4:5', note: 'Tall preview' },
      { id: 'sc_post_45', label: 'Portrait Share', ratioLabel: '4:5', width: 1080, height: 1350, aspectRatio: '4:5', note: '4:5 vertical' },
      { id: 'sc_post_sq', label: 'Square Share', ratioLabel: '1:1', width: 1080, height: 1080, aspectRatio: '1:1', note: '1:1 preview' },
      { id: 'sc_land', label: 'Landscape Clip', ratioLabel: '16:9', width: 1920, height: 1080, aspectRatio: '16:9', note: 'Wide video' },
    ],
  },
];

export function getRatioWireframeClass(width: number, height: number): string {
  const ratio = width / Math.max(1, height);
  if (ratio <= 0.62) return 'w-3.5 h-6'; // 9:16
  if (ratio <= 0.74) return 'w-4 h-6'; // 2:3
  if (ratio <= 0.9) return 'w-4.5 h-5.5'; // 4:5
  if (ratio <= 1.15) return 'w-5 h-5'; // 1:1
  return 'w-6.5 h-3.5'; // 16:9
}
