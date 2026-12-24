import type { CaptionAlignment, CaptionAnimation, CaptionPlacement, CaptionPreset } from '../types';

export interface BrandKit {
  id: string;
  name: string;
  fontFamily: string;
  textColor: string;
  accentColor: string;
  preset: CaptionPreset;
  alignment: CaptionAlignment;
  placement: CaptionPlacement;
  animation: CaptionAnimation;
  brandWatermark: string;
  outroText: string;
  createdAt: string;
}

const BRAND_KITS_STORAGE_KEY = 'reel_creator_brand_kits_v1';

export const STARTER_BRAND_KITS: BrandKit[] = [
  {
    id: 'kit_editorial_clean',
    name: 'Editorial Clean',
    fontFamily: 'Inter',
    textColor: '#FFFFFF',
    accentColor: '#3B82F6',
    preset: 'clean_box',
    alignment: 'center',
    placement: 'bottom',
    animation: 'pop',
    brandWatermark: '@yourbrand',
    outroText: 'Follow for weekly breakdowns',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'kit_creator_bold',
    name: 'Creator Bold',
    fontFamily: 'Poppins',
    textColor: '#FFFFFF',
    accentColor: '#F59E0B',
    preset: 'bold_outline',
    alignment: 'center',
    placement: 'center',
    animation: 'bounce',
    brandWatermark: '',
    outroText: 'Save this for your next edit',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export function readBrandKits(): BrandKit[] {
  try {
    const raw = window.localStorage.getItem(BRAND_KITS_STORAGE_KEY);
    if (!raw) return [...STARTER_BRAND_KITS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [...STARTER_BRAND_KITS];
    return parsed as BrandKit[];
  } catch {
    return [...STARTER_BRAND_KITS];
  }
}

export function saveBrandKit(kit: Omit<BrandKit, 'id' | 'createdAt'>): BrandKit[] {
  const existing = readBrandKits();
  const nextItem: BrandKit = {
    ...kit,
    id: `kit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  const next = [nextItem, ...existing].slice(0, 20);
  try {
    window.localStorage.setItem(BRAND_KITS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function deleteBrandKit(id: string): BrandKit[] {
  const next = readBrandKits().filter((k) => k.id !== id);
  const finalList = next.length > 0 ? next : [...STARTER_BRAND_KITS];
  try {
    window.localStorage.setItem(BRAND_KITS_STORAGE_KEY, JSON.stringify(finalList));
  } catch {
    // ignore storage errors
  }
  return finalList;
}
