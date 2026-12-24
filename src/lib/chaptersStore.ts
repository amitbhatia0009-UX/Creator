export interface VideoChapter {
  id: string;
  title: string;
  theme: string;
  startSec: number;
  endSec: number;
  summary: string;
  hookIdea: string;
}

const CHAPTERS_STORAGE_KEY = 'reel_creator_auto_chapters_v1';

function readAllChapters(): Record<string, VideoChapter[]> {
  try {
    const raw = window.localStorage.getItem(CHAPTERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getChapterStorageKey(sourceKey: string): string {
  return (sourceKey || 'default').trim().toLowerCase().slice(0, 120);
}

export function readStoredChapters(sourceKey: string): VideoChapter[] {
  const all = readAllChapters();
  const list = all[getChapterStorageKey(sourceKey)];
  return Array.isArray(list) ? list : [];
}

export function writeStoredChapters(sourceKey: string, chapters: VideoChapter[]): void {
  try {
    const all = readAllChapters();
    const key = getChapterStorageKey(sourceKey);
    if (chapters.length === 0) {
      delete all[key];
    } else {
      all[key] = chapters;
    }
    window.localStorage.setItem(CHAPTERS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export function formatYouTubeTimestamp(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatChaptersForYouTube(chapters: VideoChapter[]): string {
  return chapters
    .map((ch) => `${formatYouTubeTimestamp(ch.startSec)} ${ch.title}`)
    .join('\n');
}

export function formatChapterDuration(startSec: number, endSec: number): string {
  const dur = Math.max(1, Math.round(endSec - startSec));
  if (dur >= 60) {
    const mins = Math.floor(dur / 60);
    const secs = dur % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${dur}s`;
}
