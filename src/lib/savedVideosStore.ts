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
  videoScale?: number;
  fitMode?: 'cover' | 'contain_blur';
  audioPreset?: AudioPreset;
  musicTrackId?: string;
  musicVolume?: number;
  duckingEnabled?: boolean;
  duckLevel?: number;
  voiceVolume?: number;
  sfxVolume?: number;
  captionStyle?: Partial<CaptionStyle> &
    Pick<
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
  mediaType?: 'image' | 'video' | 'audio';
  blob: Blob;
  updatedAt: string;
}

export interface DownloadedVideoRecord {
  id: string;
  ownerId: string;
  title: string;
  sourceType: 'upload' | 'youtube';
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  youtubeUrl?: string | null;
  youtubeVideoId?: string | null;
  channelName?: string | null;
  transcript?: string;
  hasOriginalMedia: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredDownloadedVideoEntry extends DownloadedVideoRecord {
  blob: Blob;
}

const DB_NAME = 'cadence_cut_saved_videos_v1';
const DB_VERSION = 3;
const STORE_NAME = 'videos';
const SOURCE_STORE_NAME = 'sourceVideos';
const SOURCE_LIBRARY_STORE = 'sourceLibrary';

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
      if (!db.objectStoreNames.contains(SOURCE_LIBRARY_STORE)) {
        const libStore = db.createObjectStore(SOURCE_LIBRARY_STORE, { keyPath: 'id' });
        libStore.createIndex('ownerId', 'ownerId', { unique: false });
        libStore.createIndex('createdAt', 'createdAt', { unique: false });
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

export function isAudioFileOrMime(fileName?: string, mimeType?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('audio/')) return true;
  const name = (fileName || '').toLowerCase();
  return /\.(mp3|wav|m4a|aac|ogg|oga|flac|wma|opus|aiff?)$/i.test(name);
}

export async function saveVisualMediaBlob(
  scopeId: string,
  ownerId: string,
  fileName: string,
  mediaType: 'image' | 'video',
  blob: Blob
): Promise<void> {
  if (!scopeId || !blob || blob.size === 0) return;
  const db = await openDatabase();
  const entry: StoredSourceVideoEntry = {
    projectId: `bg_${scopeId}`,
    ownerId,
    fileName,
    mimeType: blob.type || (mediaType === 'image' ? 'image/jpeg' : 'video/mp4'),
    mediaType,
    blob,
    updatedAt: new Date().toISOString(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const req = store.put(entry);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Could not store background media.'));
    tx.oncomplete = () => db.close();
  });
}

export async function deleteVisualMediaBlob(scopeId: string): Promise<void> {
  if (!scopeId) return;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const req = store.delete(`bg_${scopeId}`);
    req.onerror = () => reject(req.error ?? new Error('Could not remove background media.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Could not remove background media.'));
    };
  });
}

export async function listSourceVideoBlobs(
  ownerId: string
): Promise<Record<string, { blob: Blob; fileName: string; mediaType?: 'image' | 'video' | 'audio' }>> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readonly');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const index = store.index('ownerId');
    const req = index.getAll(ownerId);
    req.onsuccess = () => {
      const rows = (req.result as StoredSourceVideoEntry[]) || [];
      const map: Record<string, { blob: Blob; fileName: string; mediaType?: 'image' | 'video' | 'audio' }> = {};
      for (const row of rows) {
        if (row.projectId && row.blob) {
          map[row.projectId] = { blob: row.blob, fileName: row.fileName, mediaType: row.mediaType };
        }
      }
      resolve(map);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not load source videos.'));
    tx.oncomplete = () => db.close();
  });
}

function stripDownloadedBlob(entry: StoredDownloadedVideoEntry): DownloadedVideoRecord {
  const { blob: _blob, ...meta } = entry;
  return meta;
}

export async function listDownloadedVideos(ownerId: string): Promise<DownloadedVideoRecord[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_LIBRARY_STORE, 'readonly');
    const store = tx.objectStore(SOURCE_LIBRARY_STORE);
    const index = store.index('ownerId');
    const req = index.getAll(ownerId);
    req.onsuccess = () => {
      const rows = (req.result as StoredDownloadedVideoEntry[]) || [];
      const metas = rows
        .map(stripDownloadedBlob)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      resolve(metas);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not load downloaded videos.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveDownloadedVideo(
  record: DownloadedVideoRecord,
  blob: Blob
): Promise<DownloadedVideoRecord> {
  if (!blob || blob.size === 0) {
    throw new Error('Video file was empty. Please try again.');
  }
  const db = await openDatabase();
  const entry: StoredDownloadedVideoEntry = { ...record, blob };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_LIBRARY_STORE, 'readwrite');
    const store = tx.objectStore(SOURCE_LIBRARY_STORE);
    const req = store.put(entry);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error ?? new Error('Could not save downloaded video.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getDownloadedVideoBlob(id: string): Promise<Blob | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_LIBRARY_STORE, 'readonly');
    const store = tx.objectStore(SOURCE_LIBRARY_STORE);
    const req = store.get(id);
    req.onsuccess = () => {
      const row = req.result as StoredDownloadedVideoEntry | undefined;
      resolve(row?.blob ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not read downloaded video file.'));
    tx.oncomplete = () => db.close();
  });
}

export async function deleteDownloadedVideo(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_LIBRARY_STORE, 'readwrite');
    const store = tx.objectStore(SOURCE_LIBRARY_STORE);
    const req = store.delete(id);
    req.onerror = () => reject(req.error ?? new Error('Could not delete downloaded video.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Could not delete downloaded video.'));
    };
  });
}

export interface CapturedVideoMeta {
  durationSec: number;
  width: number;
  height: number;
  thumbnailUrl: string;
}

/**
 * Safely probes video duration, resolution, and a JPEG thumbnail frame from a local File/Blob.
 * Always resolves even if the browser cannot decode a frame or codec.
 */
export async function captureVideoMetadataAndThumbnail(
  fileOrBlob: Blob
): Promise<CapturedVideoMeta> {
  const fallback: CapturedVideoMeta = {
    durationSec: 0,
    width: 1280,
    height: 720,
    thumbnailUrl: '',
  };
  if (typeof document === 'undefined' || !fileOrBlob || fileOrBlob.size === 0) {
    return fallback;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(fileOrBlob);
    const video = document.createElement('video');
    let settled = false;

    const cleanup = (result: CapturedVideoMeta) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      cleanup({
        durationSec: Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : 0,
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
        thumbnailUrl: '',
      });
    }, 4500);

    const captureFrame = () => {
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const durationSec =
        Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : 0;
      let thumbnailUrl = '';
      try {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          const maxW = 480;
          const scale = Math.min(1, maxW / video.videoWidth);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(160, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(90, Math.round(video.videoHeight * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            thumbnailUrl = canvas.toDataURL('image/jpeg', 0.8);
          }
        }
      } catch {
        thumbnailUrl = '';
      }
      cleanup({ durationSec, width, height, thumbnailUrl });
    };

    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    video.onloadedmetadata = () => {
      const targetTime =
        Number.isFinite(video.duration) && video.duration > 1.5
          ? Math.min(1, video.duration * 0.15)
          : 0;
      if (targetTime > 0) {
        video.onseeked = captureFrame;
        try {
          video.currentTime = targetTime;
        } catch {
          captureFrame();
        }
      } else {
        captureFrame();
      }
    };

    video.onerror = () => cleanup(fallback);
    video.src = objectUrl;
  });
}

export function getVideoExtension(mimeType: string): 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('quicktime') || lower.includes('mov')) return 'mov';
  if (lower.includes('matroska') || lower.includes('mkv')) return 'mkv';
  if (lower.includes('msvideo') || lower.includes('avi')) return 'avi';
  if (lower.includes('webm')) return 'webm';
  return 'mp4';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
