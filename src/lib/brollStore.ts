export type BrollMediaType = 'image' | 'video' | 'vector';
export type BrollPreference = 'mix' | 'photo' | 'video' | 'vector';

export interface BrollCandidate {
  mediaType: BrollMediaType;
  url: string;
  thumbnailUrl: string;
  title: string;
  source: string;
  keyword?: string;
}

export interface BrollClip {
  id: string;
  keyword: string;
  query: string;
  captionText: string;
  reason: string;
  startSec: number;
  endSec: number;
  mediaType: BrollMediaType;
  url: string;
  thumbnailUrl: string;
  title: string;
  source: string;
  enabled: boolean;
  alternates: BrollCandidate[];
}

const BROLL_STORAGE_KEY = 'reel_creator_broll_v1';

function readAllBroll(): Record<string, BrollClip[]> {
  try {
    const raw = window.localStorage.getItem(BROLL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readReelBroll(reelId: string): BrollClip[] {
  if (!reelId) return [];
  const list = readAllBroll()[reelId];
  return Array.isArray(list) ? list : [];
}

export function writeReelBroll(reelId: string, clips: BrollClip[]): void {
  if (!reelId) return;
  try {
    const all = readAllBroll();
    all[reelId] = clips.map((clip) => ({
      ...clip,
      // Avoid writing huge temporary blob URLs from local file swaps that vanish across reloads
      alternates: Array.isArray(clip.alternates) ? clip.alternates.slice(0, 4) : [],
    }));
    window.localStorage.setItem(BROLL_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}
