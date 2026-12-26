export interface CustomMusicRecord {
  id: string;
  ownerId: string;
  name: string;
  fileName: string;
  durationSec: number;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

const DB_NAME = 'cadence_cut_saved_videos_v1';
const DB_VERSION = 3;
const SOURCE_STORE_NAME = 'sourceVideos';
const MUSIC_META_KEY = 'reel_creator_custom_music_meta_v1';

export const MAX_CUSTOM_MUSIC_BYTES = 25 * 1024 * 1024; // 25 MB per background music file

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser storage is unavailable.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local media store.'));
  });
}

function readAllMeta(): Record<string, CustomMusicRecord[]> {
  try {
    const raw = window.localStorage.getItem(MUSIC_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeOwnerMeta(ownerId: string, list: CustomMusicRecord[]): void {
  try {
    const all = readAllMeta();
    all[ownerId || 'local'] = list;
    window.localStorage.setItem(MUSIC_META_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export function listCustomMusic(ownerId: string): CustomMusicRecord[] {
  const all = readAllMeta();
  const list = all[ownerId || 'local'];
  return Array.isArray(list) ? list : [];
}

function measureAudioDurationWithElement(file: File): Promise<number> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      resolve(0);
      return;
    }
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    let settled = false;
    const finish = (dur: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? Math.round(dur * 10) / 10 : 0);
    };
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    window.setTimeout(() => finish(0), 5000);
    audio.src = url;
  });
}

const ALLOWED_EXTENSIONS = /\.(mp3|wav|m4a|aac|ogg|oga|flac|webm)$/i;

export async function saveCustomMusicFile(
  ownerId: string,
  file: File
): Promise<CustomMusicRecord> {
  if (!file || file.size === 0) {
    throw new Error('Selected music file is empty.');
  }
  const isAudioMime = file.type.startsWith('audio/');
  const isAudioExt = ALLOWED_EXTENSIONS.test(file.name);
  if (!isAudioMime && !isAudioExt) {
    throw new Error('Please choose an audio file (MP3, WAV, M4A, AAC, OGG, FLAC, or WebM).');
  }
  if (file.size > MAX_CUSTOM_MUSIC_BYTES) {
    throw new Error('Background music file must be 25 MB or smaller.');
  }

  const safeOwner = ownerId || 'local';
  const id = `bgm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const durationSec = await measureAudioDurationWithElement(file);
  const cleanName =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 56) || 'Uploaded track';

  const record: CustomMusicRecord = {
    id,
    ownerId: safeOwner,
    name: cleanName,
    fileName: file.name,
    durationSec,
    mimeType: file.type || 'audio/mpeg',
    sizeBytes: file.size,
    createdAt: new Date().toISOString(),
  };

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const req = store.put({
      projectId: id,
      ownerId: safeOwner,
      fileName: file.name,
      mimeType: record.mimeType,
      mediaType: 'audio',
      blob: file,
      updatedAt: record.createdAt,
    });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Could not store music file.'));
    tx.oncomplete = () => db.close();
  });

  const existing = listCustomMusic(safeOwner);
  writeOwnerMeta(safeOwner, [record, ...existing]);
  return record;
}

export async function getCustomMusicBlob(id: string): Promise<Blob | null> {
  if (!id) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readonly');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const row = req.result as { blob?: Blob } | undefined;
      resolve(row?.blob ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not load music file.'));
    tx.oncomplete = () => db.close();
  });
}

export async function deleteCustomMusic(ownerId: string, id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const req = store.delete(id);
    req.onerror = () => reject(req.error ?? new Error('Could not remove music file.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
  });
  const next = listCustomMusic(ownerId).filter((r) => r.id !== id);
  writeOwnerMeta(ownerId, next);
}
