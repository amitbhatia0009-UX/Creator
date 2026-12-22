import type { AspectRatioFormat, AudioPreset, CaptionSegment, CaptionStyle } from '../types';

export interface SavedVideoRecord {
  id: string;
  ownerId: string;
  reelId: string;
  title: string;
  aspectRatio: AspectRatioFormat;
  width: number;
  height: number;
  durationSec: number;
  fileSizeBytes: number;
  mimeType: string;
  thumbnailUrl: string;
  captionsEnabled: boolean;
  captionVoiceEnabled: boolean;
  hasAudio: boolean;
  hasMovingVideo?: boolean;
  youtubeVideoId?: string | null;
  startSec?: number;
  focalX?: number;
  focalY?: number;
  fitMode?: 'cover' | 'contain_blur';
  audioPreset?: AudioPreset;
  captionStyle?: Pick<
    CaptionStyle,
    'fontSize' | 'textColor' | 'accentColor' | 'preset' | 'alignment' | 'verticalOffset' | 'brandWatermark'
  >;
  captions?: CaptionSegment[];
  kept: boolean;
  sourceType: 'uploaded' | 'youtube' | 'thumbnail';
  createdAt: string;
  updatedAt: string;
}

interface StoredSavedVideoEntry extends SavedVideoRecord {
  blob: Blob;
}

interface StoredSourceVideoEntry {
  projectId: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  blob: Blob;
  updatedAt: string;
}

const DB_NAME = 'cadence_cut_saved_videos_v1';
const DB_VERSION = 2;
const STORE_NAME = 'videos';
const SOURCE_STORE_NAME = 'sourceVideos';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Saved video storage is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('ownerId', 'ownerId', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(SOURCE_STORE_NAME)) {
        const sourceStore = db.createObjectStore(SOURCE_STORE_NAME, { keyPath: 'projectId' });
        sourceStore.createIndex('ownerId', 'ownerId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open saved videos database.'));
  });
}

function stripBlob(entry: StoredSavedVideoEntry): SavedVideoRecord {
  const { blob: _blob, ...meta } = entry;
  return meta;
}

export async function listSavedVideos(ownerId: string): Promise<SavedVideoRecord[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('ownerId');
    const req = index.getAll(ownerId);
    req.onsuccess = () => {
      const rows = (req.result as StoredSavedVideoEntry[]) || [];
      const metas = rows
        .map(stripBlob)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      resolve(metas);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not load saved videos.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveVideoToLibrary(
  record: SavedVideoRecord,
  blob: Blob
): Promise<SavedVideoRecord> {
  if (!blob || blob.size === 0) {
    throw new Error('Rendered video was empty. Please try again.');
  }
  const db = await openDatabase();
  const entry: StoredSavedVideoEntry = { ...record, blob };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(entry);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error ?? new Error('Could not save video.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getSavedVideoBlob(id: string): Promise<Blob | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const row = req.result as StoredSavedVideoEntry | undefined;
      resolve(row?.blob ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not read saved video file.'));
    tx.oncomplete = () => db.close();
  });
}

export async function setSavedVideoKept(id: string, kept: boolean): Promise<SavedVideoRecord | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(id);
    let updated: SavedVideoRecord | null = null;
    getReq.onsuccess = () => {
      const row = getReq.result as StoredSavedVideoEntry | undefined;
      if (!row) return;
      const next: StoredSavedVideoEntry = {
        ...row,
        kept,
        updatedAt: new Date().toISOString(),
      };
      updated = stripBlob(next);
      store.put(next);
    };
    getReq.onerror = () => reject(getReq.error ?? new Error('Could not update saved video.'));
    tx.oncomplete = () => {
      db.close();
      resolve(updated);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Could not update saved video.'));
    };
  });
}

export async function deleteSavedVideo(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onerror = () => reject(req.error ?? new Error('Could not delete saved video.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Could not delete saved video.'));
    };
  });
}

// Persist uploaded source video files per project so editing, playback & final export survive page reloads
export async function saveSourceVideoBlob(
  projectId: string,
  ownerId: string,
  fileName: string,
  blob: Blob
): Promise<void> {
  if (!projectId || !blob || blob.size === 0) return;
  const db = await openDatabase();
  const entry: StoredSourceVideoEntry = {
    projectId,
    ownerId,
    fileName,
    mimeType: blob.type || 'video/mp4',
    blob,
    updatedAt: new Date().toISOString(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const req = store.put(entry);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Could not store source video.'));
    tx.oncomplete = () => db.close();
  });
}

export async function listSourceVideoBlobs(
  ownerId: string
): Promise<Record<string, { blob: Blob; fileName: string }>> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readonly');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const index = store.index('ownerId');
    const req = index.getAll(ownerId);
    req.onsuccess = () => {
      const rows = (req.result as StoredSourceVideoEntry[]) || [];
      const map: Record<string, { blob: Blob; fileName: string }> = {};
      for (const row of rows) {
        if (row.projectId && row.blob) {
          map[row.projectId] = { blob: row.blob, fileName: row.fileName };
        }
      }
      resolve(map);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not load source videos.'));
    tx.oncomplete = () => db.close();
  });
}

export function getVideoExtension(mimeType: string): 'mp4' | 'webm' {
  return mimeType && mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
