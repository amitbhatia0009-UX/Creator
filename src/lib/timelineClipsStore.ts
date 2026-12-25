/**
 * Per-reel multi-track timeline clip & audio storage.
 * Metadata persists in localStorage; raw uploaded media blobs persist in IndexedDB
 * so large MP4/MOV/MP3/WAV files survive page reloads without exhausting localStorage.
 */

export type TimelineClipKind = 'video' | 'image' | 'blank';

export interface TimelineVideoClip {
  id: string;
  kind: TimelineClipKind;
  label: string;
  /** External/stock URL or session object URL (rehydrated from IndexedDB when hasBlob=true). */
  url?: string;
  /** Background hex color used for blank scenes or letterbox fill. */
  color: string;
  /** Start time on the reel timeline (seconds). */
  startSec: number;
  /** Active clip duration on the reel timeline (seconds). */
  durationSec: number;
  /** Source in-point offset (seconds) for trimmed videos. */
  trimInSec: number;
  /** Playback rate (0.5 - 2.0). */
  speed: number;
  /** Audio volume (0 - 1) when clip is a video with audio. */
  volume: number;
  muted?: boolean;
  /** Visual layer opacity (0.1 - 1). */
  opacity: number;
  /** Whether the media binary is saved in IndexedDB under this clip id. */
  hasBlob?: boolean;
  fileName?: string;
  mimeType?: string;
}

export interface TimelineAudioClip {
  id: string;
  label: string;
  /** Object URL or remote URL (rehydrated from IndexedDB when hasBlob=true). */
  url?: string;
  /** Start time on the reel timeline (seconds). */
  startSec: number;
  /** Active clip duration on the reel timeline (seconds). */
  durationSec: number;
  /** Source in-point offset (seconds). */
  trimInSec: number;
  /** Volume (0 - 1). */
  volume: number;
  muted?: boolean;
  /** Whether the audio binary is saved in IndexedDB under this clip id. */
  hasBlob?: boolean;
  fileName?: string;
  mimeType?: string;
}

export interface ReelHiddenTracks {
  v1?: boolean;
  v2?: boolean;
  a1?: boolean;
}

export interface ReelTimelineSequence {
  videoClips: TimelineVideoClip[];
  audioClips: TimelineAudioClip[];
  /** Horizontal timeline offset (seconds) for the main reel clip on V1. */
  mainReelOffsetSec?: number;
  /** Per-track visibility flags (C1 uses captions toggle, A2 uses SFX toggle). */
  hiddenTracks?: ReelHiddenTracks;
  /** Canvas background color for blank areas / Edit drawer swatch. */
  backgroundColor: string;
}

const STORAGE_PREFIX = 'cadence_timeline_seq_v1_';
const IDB_NAME = 'cadence_timeline_media_v1';
const IDB_STORE = 'blobs';
const IDB_VERSION = 1;

export const DEFAULT_SEQUENCE: ReelTimelineSequence = {
  videoClips: [],
  audioClips: [],
  mainReelOffsetSec: 0,
  hiddenTracks: {},
  backgroundColor: '#0F172A',
};

export const SCENE_COLOR_SWATCHES = [
  '#0F172A',
  '#1E293B',
  '#2563EB',
  '#4F46E5',
  '#0D9488',
  '#DC2626',
  '#EA580C',
  '#F59E0B',
  '#16A34A',
  '#FFFFFF',
] as const;

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open timeline media store'));
  });
}

export async function saveTimelineBlob(id: string, blob: Blob): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal fallback: keep active in-session object URL working
  }
}

export async function getTimelineBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function deleteTimelineBlob(id: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export function readReelTimelineSequence(reelId: string): ReelTimelineSequence {
  if (!reelId) return { ...DEFAULT_SEQUENCE };
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${reelId}`);
    if (!raw) return { ...DEFAULT_SEQUENCE };
    const parsed = JSON.parse(raw) as Partial<ReelTimelineSequence>;
    return {
      videoClips: Array.isArray(parsed.videoClips)
        ? parsed.videoClips.map((c) => ({
            ...c,
            // Drop stale blob: URLs from previous sessions so rehydration restores them cleanly
            url: c.hasBlob && c.url?.startsWith('blob:') ? undefined : c.url,
          }))
        : [],
      audioClips: Array.isArray(parsed.audioClips)
        ? parsed.audioClips.map((c) => ({
            ...c,
            url: c.hasBlob && c.url?.startsWith('blob:') ? undefined : c.url,
          }))
        : [],
      mainReelOffsetSec:
        typeof parsed.mainReelOffsetSec === 'number' && Number.isFinite(parsed.mainReelOffsetSec)
          ? Math.max(0, Number(parsed.mainReelOffsetSec.toFixed(2)))
          : 0,
      hiddenTracks:
        parsed.hiddenTracks && typeof parsed.hiddenTracks === 'object'
          ? {
              v1: Boolean(parsed.hiddenTracks.v1),
              v2: Boolean(parsed.hiddenTracks.v2),
              a1: Boolean(parsed.hiddenTracks.a1),
            }
          : {},
      backgroundColor:
        typeof parsed.backgroundColor === 'string' && parsed.backgroundColor.trim()
          ? parsed.backgroundColor
          : '#0F172A',
    };
  } catch {
    return { ...DEFAULT_SEQUENCE };
  }
}

export function writeReelTimelineSequence(reelId: string, seq: ReelTimelineSequence): void {
  if (!reelId) return;
  try {
    // Strip ephemeral blob: URLs when serializing persisted entries that have IndexedDB blobs
    const sanitized: ReelTimelineSequence = {
      backgroundColor: seq.backgroundColor || '#0F172A',
      mainReelOffsetSec:
        typeof seq.mainReelOffsetSec === 'number' && Number.isFinite(seq.mainReelOffsetSec)
          ? Math.max(0, Number(seq.mainReelOffsetSec.toFixed(2)))
          : 0,
      hiddenTracks: seq.hiddenTracks
        ? {
            v1: Boolean(seq.hiddenTracks.v1),
            v2: Boolean(seq.hiddenTracks.v2),
            a1: Boolean(seq.hiddenTracks.a1),
          }
        : {},
      videoClips: seq.videoClips.map((c) => ({
        ...c,
        url: c.hasBlob && c.url?.startsWith('blob:') ? undefined : c.url,
      })),
      audioClips: seq.audioClips.map((c) => ({
        ...c,
        url: c.hasBlob && c.url?.startsWith('blob:') ? undefined : c.url,
      })),
    };
    window.localStorage.setItem(`${STORAGE_PREFIX}${reelId}`, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
}

export async function rehydrateTimelineSequence(
  seq: ReelTimelineSequence
): Promise<ReelTimelineSequence> {
  const videoClips = await Promise.all(
    seq.videoClips.map(async (clip) => {
      if (clip.hasBlob && !clip.url) {
        const blob = await getTimelineBlob(clip.id);
        if (blob) return { ...clip, url: URL.createObjectURL(blob) };
      }
      return clip;
    })
  );
  const audioClips = await Promise.all(
    seq.audioClips.map(async (clip) => {
      if (clip.hasBlob && !clip.url) {
        const blob = await getTimelineBlob(clip.id);
        if (blob) return { ...clip, url: URL.createObjectURL(blob) };
      }
      return clip;
    })
  );
  return { ...seq, videoClips, audioClips };
}

export function probeMediaDuration(file: File, kind: 'video' | 'audio'): Promise<number> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    el.preload = 'metadata';
    const done = (sec: number) => {
      URL.revokeObjectURL(objectUrl);
      resolve(Number.isFinite(sec) && sec > 0 ? Math.min(600, Math.max(0.5, Number(sec.toFixed(2)))) : 5);
    };
    const timer = window.setTimeout(() => done(5), 3500);
    el.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(el.duration);
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      done(5);
    };
    el.src = objectUrl;
  });
}

export function isAudioFile(file: File): boolean {
  return (
    file.type.startsWith('audio/') ||
    /\.(mp3|wav|m4a|aac|ogg|flac|opus|weba)$/i.test(file.name)
  );
}

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(file.name)
  );
}

export function isVideoFile(file: File): boolean {
  return (
    file.type.startsWith('video/') ||
    /\.(mp4|mov|webm|m4v|mkv|avi)$/i.test(file.name)
  );
}

export function createBlankSceneClip(
  startSec: number,
  durationSec = 4,
  color = '#1E293B',
  label = 'Blank scene'
): TimelineVideoClip {
  return {
    id: `vclip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'blank',
    label,
    color,
    startSec: Number(Math.max(0, startSec).toFixed(2)),
    durationSec: Number(Math.max(0.5, Math.min(120, durationSec)).toFixed(2)),
    trimInSec: 0,
    speed: 1,
    volume: 1,
    opacity: 1,
  };
}
