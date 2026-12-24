import type { SfxCategory } from './audioSfx';

export type CustomSfxCategory = SfxCategory | 'custom';

export interface CustomSfxRecord {
  id: string;
  ownerId: string;
  name: string;
  category: CustomSfxCategory;
  durationSec: number;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

const DB_NAME = 'cadence_cut_saved_videos_v1';
const DB_VERSION = 3;
const SOURCE_STORE_NAME = 'sourceVideos';
const SFX_META_KEY = 'reel_creator_custom_sfx_meta_v1';
const MIXER_PREFS_KEY = 'reel_creator_mixer_prefs_v1';

export const MAX_CUSTOM_SFX_BYTES = 10 * 1024 * 1024; // 10 MB per sound effect file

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

function readAllMeta(): Record<string, CustomSfxRecord[]> {
  try {
    const raw = window.localStorage.getItem(SFX_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeOwnerMeta(ownerId: string, list: CustomSfxRecord[]): void {
  try {
    const all = readAllMeta();
    all[ownerId || 'local'] = list;
    window.localStorage.setItem(SFX_META_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export function listCustomSfx(ownerId: string): CustomSfxRecord[] {
  const all = readAllMeta();
  const list = all[ownerId || 'local'];
  return Array.isArray(list) ? list : [];
}

let sharedCtx: AudioContext | null = null;
function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) sharedCtx = new Ctx();
  return sharedCtx;
}

const decodedCache = new Map<string, AudioBuffer>();
const customPeaksCache = new Map<string, number[]>();

export async function decodeCustomSfxBuffer(id: string, blob: Blob): Promise<AudioBuffer | null> {
  const cached = decodedCache.get(id);
  if (cached) return cached;
  const ctx = getCtx();
  if (!ctx) return null;
  try {
    const arr = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    decodedCache.set(id, decoded);
    return decoded;
  } catch {
    return null;
  }
}

export async function measureAudioDurationSec(blob: Blob): Promise<number> {
  const ctx = getCtx();
  if (!ctx) return 1.0;
  try {
    const arr = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    return Math.max(0.05, Number(decoded.duration.toFixed(2)));
  } catch {
    return 1.0;
  }
}

export async function getCustomSfxPeaks(
  id: string,
  blob: Blob,
  barCount = 72
): Promise<number[]> {
  const key = `${id}:${barCount}`;
  const cached = customPeaksCache.get(key);
  if (cached) return cached;

  const buffer = await decodeCustomSfxBuffer(id, blob);
  if (!buffer) return Array.from({ length: barCount }, () => 0.15);

  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const total = ch0.length;
  const blockSize = Math.max(1, Math.floor(total / barCount));
  const raw: number[] = [];
  let maxPeak = 0.001;
  for (let b = 0; b < barCount; b += 1) {
    const start = b * blockSize;
    const end = b === barCount - 1 ? total : Math.min(total, start + blockSize);
    let peak = 0;
    for (let i = start; i < end; i += 1) {
      const amp = Math.max(Math.abs(ch0[i]), Math.abs(ch1[i]));
      if (amp > peak) peak = amp;
    }
    raw.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }
  const normalized = raw.map((v) => Math.max(0.06, Math.min(1, v / maxPeak)));
  customPeaksCache.set(key, normalized);
  return normalized;
}

export async function saveCustomSfxFile(
  ownerId: string,
  file: File,
  category: CustomSfxCategory = 'custom'
): Promise<CustomSfxRecord> {
  if (!file || file.size === 0) {
    throw new Error('Selected sound file is empty.');
  }
  if (file.size > MAX_CUSTOM_SFX_BYTES) {
    throw new Error('Sound effect file must be 10 MB or smaller.');
  }
  const safeOwner = ownerId || 'local';
  const id = `sfx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const durationSec = await measureAudioDurationSec(file);
  const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 48) || 'Custom SFX';
  const record: CustomSfxRecord = {
    id,
    ownerId: safeOwner,
    name: cleanName,
    category,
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
    req.onerror = () => reject(req.error ?? new Error('Could not store sound file.'));
    tx.oncomplete = () => db.close();
  });

  const existing = listCustomSfx(safeOwner);
  writeOwnerMeta(safeOwner, [record, ...existing]);
  return record;
}

export async function getCustomSfxBlob(id: string): Promise<Blob | null> {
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
    req.onerror = () => reject(req.error ?? new Error('Could not load sound file.'));
    tx.oncomplete = () => db.close();
  });
}

export async function deleteCustomSfx(ownerId: string, id: string): Promise<void> {
  decodedCache.delete(id);
  for (const key of Array.from(customPeaksCache.keys())) {
    if (key.startsWith(`${id}:`)) customPeaksCache.delete(key);
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SOURCE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SOURCE_STORE_NAME);
    const req = store.delete(id);
    req.onerror = () => reject(req.error ?? new Error('Could not remove sound file.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
  });
  const next = listCustomSfx(ownerId).filter((r) => r.id !== id);
  writeOwnerMeta(ownerId, next);
}

export async function playCustomSfxBlob(
  id: string,
  blob: Blob,
  options: { volume?: number; offsetSec?: number; loop?: boolean; onEnded?: () => void } = {}
): Promise<{
  stop: () => void;
  durationSec: number;
  startCtxTime: number;
  offsetSec: number;
  loop: boolean;
  ctx: AudioContext;
} | null> {
  const ctx = getCtx();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  const buffer = await decodeCustomSfxBuffer(id, blob);
  if (!buffer) return null;

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const loop = Boolean(options.loop);
  src.loop = loop;

  const gain = ctx.createGain();
  gain.gain.value = Math.max(0.05, Math.min(1.5, options.volume ?? 0.7)) * 0.85;
  src.connect(gain);
  gain.connect(ctx.destination);

  const durationSec = buffer.duration;
  const safeOffset = Math.max(0, Math.min(Math.max(0, durationSec - 0.02), options.offsetSec ?? 0));
  let stopped = false;
  src.onended = () => {
    if (!stopped && !loop) {
      stopped = true;
      options.onEnded?.();
    }
  };
  const startCtxTime = ctx.currentTime;
  src.start(startCtxTime, safeOffset);

  return {
    durationSec,
    startCtxTime,
    offsetSec: safeOffset,
    loop,
    ctx,
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        src.stop();
        src.disconnect();
        gain.disconnect();
      } catch {
        // already stopped
      }
    },
  };
}

/**
 * Encodes any mix of custom uploaded SFX cues into a compact WAV/PCM blob
 * (only when custom uploaded SFX cues are actually used in a reel).
 */
export async function buildCustomSfxMixWav(options: {
  cues: Array<{ sfxId: string; triggerSec: number }>;
  customBlobs: Record<string, Blob>;
  durationSec: number;
  sfxVolume: number;
}): Promise<Blob | null> {
  const customCues = options.cues.filter(
    (c) => c.sfxId.startsWith('custom:') && options.customBlobs[c.sfxId.replace(/^custom:/, '')]
  );
  if (customCues.length === 0) return null;

  const sampleRate = 24000; // Clean, crisp, and 45% smaller than 44.1 kHz
  const safeDur = Math.max(1, Math.min(120, options.durationSec || 30));
  const totalFrames = Math.round(safeDur * sampleRate);
  const mixL = new Float32Array(totalFrames);
  const mixR = new Float32Array(totalFrames);
  const safeVol = Math.max(0.05, Math.min(1.5, options.sfxVolume || 0.7)) * 0.85;

  for (const cue of customCues) {
    const rawId = cue.sfxId.replace(/^custom:/, '');
    const blob = options.customBlobs[rawId];
    if (!blob) continue;
    const decoded = await decodeCustomSfxBuffer(rawId, blob);
    if (!decoded) continue;

    const ratio = decoded.sampleRate / sampleRate;
    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : ch0;
    const startIdx = Math.max(0, Math.round(cue.triggerSec * sampleRate));
    if (startIdx >= totalFrames) continue;
    const len = Math.min(totalFrames - startIdx, Math.floor(decoded.length / ratio));
    for (let i = 0; i < len; i += 1) {
      const sIdx = Math.min(decoded.length - 1, Math.floor(i * ratio));
      mixL[startIdx + i] += ch0[sIdx] * safeVol;
      mixR[startIdx + i] += ch1[sIdx] * safeVol;
    }
  }

  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = totalFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  let off = 44;
  for (let i = 0; i < totalFrames; i += 1) {
    view.setInt16(off, Math.round(Math.max(-1, Math.min(1, Math.tanh(mixL[i]))) * 32767), true);
    view.setInt16(off + 2, Math.round(Math.max(-1, Math.min(1, Math.tanh(mixR[i]))) * 32767), true);
    off += 4;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export interface ReelMixerPrefs {
  sourceVolume: number; // 0.0 to 1.5
  voiceVolume: number;  // 0.0 to 1.5
  musicVolume: number;  // 0.0 to 1.5
  sfxVolume: number;    // 0.0 to 1.5
}

export const DEFAULT_MIXER_PREFS: ReelMixerPrefs = {
  sourceVolume: 1.0,
  voiceVolume: 1.0,
  musicVolume: 0.35,
  sfxVolume: 0.65,
};

function readAllMixer(): Record<string, Partial<ReelMixerPrefs>> {
  try {
    const raw = window.localStorage.getItem(MIXER_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readReelMixerPrefs(reelId: string): ReelMixerPrefs {
  if (!reelId) return { ...DEFAULT_MIXER_PREFS };
  const saved = readAllMixer()[reelId];
  if (!saved) return { ...DEFAULT_MIXER_PREFS };
  const clamp = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1.5, v)) : fallback;
  return {
    sourceVolume: clamp(saved.sourceVolume, DEFAULT_MIXER_PREFS.sourceVolume),
    voiceVolume: clamp(saved.voiceVolume, DEFAULT_MIXER_PREFS.voiceVolume),
    musicVolume: clamp(saved.musicVolume, DEFAULT_MIXER_PREFS.musicVolume),
    sfxVolume: clamp(saved.sfxVolume, DEFAULT_MIXER_PREFS.sfxVolume),
  };
}

export function writeReelMixerPrefs(reelId: string, prefs: ReelMixerPrefs): void {
  if (!reelId) return;
  try {
    const all = readAllMixer();
    all[reelId] = prefs;
    window.localStorage.setItem(MIXER_PREFS_KEY, JSON.stringify(all));
  } catch {
    // ignore quota errors
  }
}
