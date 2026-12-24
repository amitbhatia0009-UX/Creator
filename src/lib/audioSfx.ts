import type { CaptionSegment } from '../types';

export type SfxCategory = 'riser' | 'whoosh' | 'pop';

export type SfxId =
  | 'riser_cinematic'
  | 'riser_tension'
  | 'riser_reverse'
  | 'whoosh_clean'
  | 'whoosh_deep'
  | 'whoosh_air'
  | 'pop_bubble'
  | 'pop_snap'
  | 'pop_ding';

export type SfxAutoSyncMode = 'highlights' | 'every_caption' | 'hook_only';

export interface SfxDefinition {
  id: SfxId;
  category: SfxCategory;
  name: string;
  description: string;
  durationSec: number;
  license: 'Royalty-free';
}

export interface SfxCue {
  id: string;
  sfxId: SfxId | string;
  category: SfxCategory;
  triggerSec: number;
  baseTriggerSec?: number;
  label: string;
  captionIndex: number;
  muted?: boolean;
  isCustom?: boolean;
}

export interface SfxCueOverride {
  sfxId?: string; // per-cue replacement (built-in SfxId or custom:<id>)
  offsetSec?: number; // nudge delta relative to auto-synced time (-5s to +5s)
  muted?: boolean;
  deleted?: boolean;
}

export interface ReelSfxPrefs {
  enabled: boolean;
  autoSyncMode: SfxAutoSyncMode;
  riserEnabled: boolean;
  riserId: SfxId | string;
  whooshEnabled: boolean;
  whooshId: SfxId | string;
  popEnabled: boolean;
  popId: SfxId | string;
  volume: number; // 0.0 to 1.5
  cueOverrides?: Record<string, SfxCueOverride>;
}

export const SFX_LIBRARY: SfxDefinition[] = [
  // Risers — build anticipation right into a hook or highlight peak
  {
    id: 'riser_cinematic',
    category: 'riser',
    name: 'Cinema Swell',
    description: 'Smooth harmonic lift with airy shimmer into key reveals',
    durationSec: 1.05,
    license: 'Royalty-free',
  },
  {
    id: 'riser_tension',
    category: 'riser',
    name: 'Pulse Riser',
    description: 'Energetic synth pitch-rise ideal for scroll-stopping hooks',
    durationSec: 0.85,
    license: 'Royalty-free',
  },
  {
    id: 'riser_reverse',
    category: 'riser',
    name: 'Air Lift',
    description: 'Tight reverse-breath noise sweep before a punchline',
    durationSec: 0.65,
    license: 'Royalty-free',
  },
  // Whooshes — crisp transition hits on caption changes
  {
    id: 'whoosh_clean',
    category: 'whoosh',
    name: 'Clean Whip',
    description: 'Fast stereo bandpass whip for snappy vertical cuts',
    durationSec: 0.36,
    license: 'Royalty-free',
  },
  {
    id: 'whoosh_deep',
    category: 'whoosh',
    name: 'Sub Sweep',
    description: 'Weighted low-mid swoosh with a smooth cinematic tail',
    durationSec: 0.52,
    license: 'Royalty-free',
  },
  {
    id: 'whoosh_air',
    category: 'whoosh',
    name: 'Silk Swoosh',
    description: 'Light, airy brush transition for calm editorial pacing',
    durationSec: 0.4,
    license: 'Royalty-free',
  },
  // Pops — sharp accents synced to highlighted emphasis words
  {
    id: 'pop_bubble',
    category: 'pop',
    name: 'Bubble Pop',
    description: 'Classic warm pitch-drop pop for highlighted words',
    durationSec: 0.14,
    license: 'Royalty-free',
  },
  {
    id: 'pop_snap',
    category: 'pop',
    name: 'Crisp Click',
    description: 'Snappy creator UI accent for fast caption emphasis',
    durationSec: 0.11,
    license: 'Royalty-free',
  },
  {
    id: 'pop_ding',
    category: 'pop',
    name: 'Spark Chime',
    description: 'Bright harmonic ping for standout takeaways & numbers',
    durationSec: 0.32,
    license: 'Royalty-free',
  },
];

export const SFX_CATEGORY_META: Record<
  SfxCategory,
  { label: string; shortLabel: string; accentClass: string; badgeClass: string }
> = {
  riser: {
    label: 'Risers',
    shortLabel: 'Riser',
    accentClass: 'text-amber-700',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  whoosh: {
    label: 'Whooshes',
    shortLabel: 'Whoosh',
    accentClass: 'text-blue-700',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  pop: {
    label: 'Pops',
    shortLabel: 'Pop',
    accentClass: 'text-emerald-700',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export const DEFAULT_SFX_PREFS: ReelSfxPrefs = {
  enabled: false,
  autoSyncMode: 'highlights',
  riserEnabled: true,
  riserId: 'riser_cinematic',
  whooshEnabled: true,
  whooshId: 'whoosh_clean',
  popEnabled: true,
  popId: 'pop_bubble',
  volume: 0.6,
};

const SFX_PREFS_STORAGE_KEY = 'reel_creator_sfx_prefs_v1';

function readAllSfxPrefs(): Record<string, Partial<ReelSfxPrefs>> {
  try {
    const raw = window.localStorage.getItem(SFX_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getSfxDef(id: SfxId | string): SfxDefinition {
  return SFX_LIBRARY.find((item) => item.id === id) ?? SFX_LIBRARY[0];
}

export function isCustomSfxId(id?: string): boolean {
  return typeof id === 'string' && id.startsWith('custom:');
}

export function readReelSfxPrefs(reelId: string): ReelSfxPrefs {
  if (!reelId) return { ...DEFAULT_SFX_PREFS };
  const all = readAllSfxPrefs();
  const saved = all[reelId];
  if (!saved) return { ...DEFAULT_SFX_PREFS };
  const validMode =
    saved.autoSyncMode === 'every_caption' || saved.autoSyncMode === 'hook_only'
      ? saved.autoSyncMode
      : 'highlights';
  const validRiser =
    isCustomSfxId(saved.riserId) ||
    SFX_LIBRARY.some((s) => s.id === saved.riserId && s.category === 'riser')
      ? String(saved.riserId)
      : DEFAULT_SFX_PREFS.riserId;
  const validWhoosh =
    isCustomSfxId(saved.whooshId) ||
    SFX_LIBRARY.some((s) => s.id === saved.whooshId && s.category === 'whoosh')
      ? String(saved.whooshId)
      : DEFAULT_SFX_PREFS.whooshId;
  const validPop =
    isCustomSfxId(saved.popId) ||
    SFX_LIBRARY.some((s) => s.id === saved.popId && s.category === 'pop')
      ? String(saved.popId)
      : DEFAULT_SFX_PREFS.popId;
  const safeVol =
    typeof saved.volume === 'number' && Number.isFinite(saved.volume)
      ? Math.max(0, Math.min(1.5, saved.volume))
      : DEFAULT_SFX_PREFS.volume;
  const cueOverrides =
    saved.cueOverrides && typeof saved.cueOverrides === 'object' ? saved.cueOverrides : {};
  return {
    enabled: Boolean(saved.enabled),
    autoSyncMode: validMode,
    riserEnabled: saved.riserEnabled !== false,
    riserId: validRiser,
    whooshEnabled: saved.whooshEnabled !== false,
    whooshId: validWhoosh,
    popEnabled: saved.popEnabled !== false,
    popId: validPop,
    volume: safeVol,
    cueOverrides,
  };
}

export function writeReelSfxPrefs(reelId: string, prefs: ReelSfxPrefs): void {
  if (!reelId) return;
  try {
    const all = readAllSfxPrefs();
    all[reelId] = prefs;
    window.localStorage.setItem(SFX_PREFS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Estimates when the emphasized word in a caption line is highlighted,
 * matching word-by-word karaoke timing.
 */
function findHighlightOffsetSec(seg: CaptionSegment): number | null {
  const emphasis = (seg.emphasisWord || '').trim().toLowerCase().replace(/[^\w'-]/g, '');
  if (!emphasis) return null;
  const words = (seg.text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return seg.startSec;
  const segDur = Math.max(0.4, seg.endSec - seg.startSec);
  const idx = words.findIndex((w) => {
    const clean = w.toLowerCase().replace(/[^\w'-]/g, '');
    return clean === emphasis || clean.includes(emphasis);
  });
  const ratio = idx >= 0 ? idx / Math.max(1, words.length) : 0.35;
  return Number(Math.max(seg.startSec, Math.min(seg.endSec - 0.12, seg.startSec + ratio * segDur)).toFixed(2));
}

/**
 * Automatically creates chronologically sorted riser, whoosh, and pop cues
 * synced to the reel's caption transitions and highlighted emphasis words.
 */
export function buildAutoSfxCues(
  captions: CaptionSegment[],
  durationSec: number,
  prefs: ReelSfxPrefs
): SfxCue[] {
  if (!prefs.enabled || !Array.isArray(captions) || captions.length === 0) {
    return [];
  }
  const safeDur = Math.max(2, durationSec || 30);
  const cues: SfxCue[] = [];
  const riserDef = getSfxDef(prefs.riserId);
  const overrides = prefs.cueOverrides ?? {};

  const pushCue = (cue: SfxCue) => {
    const ov = overrides[cue.id];
    if (ov?.deleted) return;
    const baseTriggerSec = cue.triggerSec;
    const adjusted = Math.max(
      0,
      Math.min(safeDur - 0.05, Number((baseTriggerSec + (ov?.offsetSec ?? 0)).toFixed(2)))
    );
    if (adjusted < 0 || adjusted >= safeDur - 0.05) return;
    // Prevent harsh stacking when two cues land within 160ms of the same category
    const duplicate = cues.some(
      (c) => c.category === cue.category && Math.abs(c.triggerSec - adjusted) < 0.16
    );
    if (!duplicate) {
      const overriddenSfxId =
        typeof ov?.sfxId === 'string' && ov.sfxId.trim().length > 0 ? ov.sfxId.trim() : cue.sfxId;
      const customFlag = isCustomSfxId(overriddenSfxId);
      const nextDef = !customFlag
        ? SFX_LIBRARY.find((item) => item.id === overriddenSfxId)
        : undefined;
      cues.push({
        ...cue,
        sfxId: overriddenSfxId,
        category: nextDef ? nextDef.category : cue.category,
        label: nextDef && overriddenSfxId !== cue.sfxId ? nextDef.name : cue.label,
        baseTriggerSec,
        triggerSec: adjusted,
        muted: Boolean(ov?.muted),
        isCustom: customFlag,
      });
    }
  };

  captions.forEach((seg, idx) => {
    const segStart = Math.max(0, Math.min(safeDur - 0.15, Number(seg.startSec || 0)));
    const highlightTime = findHighlightOffsetSec(seg);

    // 1. Risers lead into the opening hook or a midpoint climax highlight
    if (prefs.riserEnabled) {
      const isOpeningHook = idx === 0;
      const isClimax =
        prefs.autoSyncMode === 'highlights' &&
        captions.length >= 4 &&
        idx === Math.floor(captions.length / 2);

      if (isOpeningHook) {
        const targetPeak = highlightTime !== null && highlightTime > 0.35 ? highlightTime : Math.min(safeDur - 0.1, segStart + riserDef.durationSec);
        const startAt = Math.max(0, Number((targetPeak - riserDef.durationSec).toFixed(2)));
        pushCue({
          id: `riser_${idx}`,
          sfxId: prefs.riserId,
          category: 'riser',
          triggerSec: startAt,
          label: 'Hook riser',
          captionIndex: idx,
        });
      } else if (isClimax) {
        const startAt = Math.max(0.2, Number((segStart - Math.min(riserDef.durationSec * 0.85, segStart - 0.2)).toFixed(2)));
        pushCue({
          id: `riser_${idx}`,
          sfxId: prefs.riserId,
          category: 'riser',
          triggerSec: startAt,
          label: 'Mid-reel lift',
          captionIndex: idx,
        });
      }
    }

    // 2. Whooshes fire on caption transitions
    if (prefs.whooshEnabled && prefs.autoSyncMode !== 'hook_only') {
      const shouldWhoosh =
        prefs.autoSyncMode === 'every_caption'
          ? idx >= 0
          : idx > 0 && (idx % 2 === 1 || Boolean(seg.emphasisWord?.trim()));
      if (shouldWhoosh && (idx > 0 || prefs.autoSyncMode === 'every_caption')) {
        pushCue({
          id: `whoosh_${idx}`,
          sfxId: prefs.whooshId,
          category: 'whoosh',
          triggerSec: Number(segStart.toFixed(2)),
          label: idx === 0 ? 'Opening whoosh' : 'Caption transition',
          captionIndex: idx,
        });
      }
    }

    // 3. Pops land right on emphasized highlight words
    if (prefs.popEnabled) {
      const shouldPop =
        prefs.autoSyncMode === 'hook_only' ? idx === 0 : true;
      if (shouldPop && highlightTime !== null) {
        const cleanWord = seg.emphasisWord.trim().slice(0, 20);
        pushCue({
          id: `pop_${idx}`,
          sfxId: prefs.popId,
          category: 'pop',
          triggerSec: highlightTime,
          label: cleanWord ? `Highlight "${cleanWord}"` : 'Word emphasis',
          captionIndex: idx,
        });
      }
    }
  });

  return cues.sort((a, b) => a.triggerSec - b.triggerSec);
}

// Deterministic pseudo-random generator for clean, repeatable noise synthesis
function createNoiseGen(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

const synthCache = new Map<string, [Float32Array, Float32Array]>();

/**
 * Synthesizes stereo float32 PCM buffers for a royalty-free SFX asset.
 * Shared identically by live Web Audio preview and offline WAV/MP4 export.
 */
export function synthesizeSfxStereo(
  sfxId: SfxId,
  sampleRate = 48000
): [Float32Array, Float32Array] {
  const key = `${sfxId}:${sampleRate}`;
  const cached = synthCache.get(key);
  if (cached) return cached;

  const def = getSfxDef(sfxId);
  const length = Math.max(256, Math.round(def.durationSec * sampleRate));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rand = createNoiseGen(
    sfxId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 1337)
  );

  let lpL = 0;
  let lpR = 0;
  let bpL = 0;
  let bpR = 0;
  let phase1 = 0;
  let phase2 = 0;

  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const p = i / (length - 1); // 0 -> 1
    let sampleL = 0;
    let sampleR = 0;

    if (sfxId === 'riser_cinematic') {
      // Exponential crescendo with harmonic fifth + sweeping air
      const env = Math.pow(p, 2.3) * (p > 0.94 ? (1 - p) / 0.06 : 1);
      const baseFreq = 110 * Math.pow(4.5, p);
      phase1 += (2 * Math.PI * baseFreq) / sampleRate;
      phase2 += (2 * Math.PI * baseFreq * 1.498) / sampleRate;
      const tone = 0.55 * Math.sin(phase1) + 0.25 * Math.sin(phase2) + 0.15 * Math.sin(phase1 * 2);
      const n = rand();
      const cutoff = 0.02 + 0.35 * Math.pow(p, 2);
      lpL += cutoff * (n - lpL);
      const air = n - lpL;
      sampleL = (tone * 0.55 + air * 0.45) * env * 0.85;
      sampleR = (tone * 0.5 + air * 0.52) * env * 0.85;
    } else if (sfxId === 'riser_tension') {
      // Energetic modulated pitch lift
      const env = Math.pow(p, 1.9) * (p > 0.95 ? (1 - p) / 0.05 : 1);
      const pulse = 0.72 + 0.28 * Math.sin(2 * Math.PI * (6 + 14 * p) * t);
      const freq = 160 * Math.pow(6, p);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      phase2 += (2 * Math.PI * freq * 2.01) / sampleRate;
      const saw = Math.sin(phase1) + 0.45 * Math.sin(phase2);
      const n = rand();
      lpL += (0.04 + 0.3 * p) * (n - lpL);
      sampleL = (saw * 0.48 * pulse + (n - lpL) * 0.28) * env * 0.8;
      sampleR = (saw * 0.45 * pulse + (n - lpL) * 0.32) * env * 0.8;
    } else if (sfxId === 'riser_reverse') {
      // Tight reverse cymbal/air swell
      const env = Math.pow(p, 3.0) * (p > 0.93 ? (1 - p) / 0.07 : 1);
      const nL = rand();
      const nR = rand();
      const alpha = 0.08 + 0.5 * p;
      lpL += alpha * (nL - lpL);
      lpR += alpha * (nR - lpR);
      const airL = nL - lpL * 0.7;
      const airR = nR - lpR * 0.7;
      sampleL = airL * env * 0.9;
      sampleR = airR * env * 0.9;
    } else if (sfxId === 'whoosh_clean') {
      // Crisp stereo bandpass noise whip panning L -> R
      const env = Math.sin(Math.PI * Math.pow(p, 0.72));
      const pan = Math.max(0.2, Math.min(1, 0.25 + p * 0.75));
      const panL = 1 - pan * 0.45;
      const panR = 0.55 + pan * 0.45;
      const n = rand();
      const freq = 260 + 2600 * Math.sin(Math.PI * p);
      const c = Math.min(0.65, (2 * Math.PI * freq) / sampleRate);
      lpL += c * (n - lpL);
      bpL += c * (lpL - bpL);
      const out = (lpL - bpL) * env * 1.45;
      sampleL = out * panL;
      sampleR = out * panR;
    } else if (sfxId === 'whoosh_deep') {
      // Weighted sub-bass swoosh with low-mid body
      const env = Math.sin(Math.PI * Math.pow(p, 0.65));
      const subFreq = 165 * Math.pow(0.32, p);
      phase1 += (2 * Math.PI * subFreq) / sampleRate;
      const sub = Math.sin(phase1) * 0.52;
      const n = rand();
      const c = Math.min(0.4, (2 * Math.PI * (140 + 1200 * Math.sin(Math.PI * p))) / sampleRate);
      lpL += c * (n - lpL);
      bpL += c * (lpL - bpL);
      const air = (lpL - bpL) * 1.1;
      const pan = 0.35 + p * 0.65;
      sampleL = (sub + air) * env * (1 - pan * 0.35) * 0.95;
      sampleR = (sub + air) * env * (0.65 + pan * 0.35) * 0.95;
    } else if (sfxId === 'whoosh_air') {
      // Soft high airy sweep
      const env = Math.sin(Math.PI * Math.pow(p, 0.8)) * 0.9;
      const nL = rand();
      const nR = rand();
      const c = Math.min(0.7, (2 * Math.PI * (650 + 3400 * Math.sin(Math.PI * p))) / sampleRate);
      lpL += c * (nL - lpL);
      lpR += c * (nR - lpR);
      bpL += c * 0.6 * (lpL - bpL);
      bpR += c * 0.6 * (lpR - bpR);
      sampleL = (lpL - bpL) * env * 1.1;
      sampleR = (lpR - bpR) * env * 1.1;
    } else if (sfxId === 'pop_bubble') {
      // Crisp bubble pop: fast upward-then-downward pitch sine
      const env = Math.exp(-t * 28) * Math.min(1, t / 0.004);
      const freq = 260 + 520 * Math.exp(-t * 36);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const body = Math.sin(phase1) + 0.18 * Math.sin(phase1 * 2);
      sampleL = body * env * 0.9;
      sampleR = body * env * 0.9;
    } else if (sfxId === 'pop_snap') {
      // Ultra-snappy creator click/pop
      const clickEnv = Math.exp(-t * 95) * Math.min(1, t / 0.0015);
      const toneEnv = Math.exp(-t * 44) * Math.min(1, t / 0.003);
      const freq = 980 * Math.exp(-t * 22) + 280;
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const n = rand();
      lpL += 0.45 * (n - lpL);
      const out = Math.sin(phase1) * toneEnv * 0.72 + (n - lpL) * clickEnv * 0.55;
      sampleL = out * 0.9;
      sampleR = out * 0.9;
    } else if (sfxId === 'pop_ding') {
      // Bright harmonic chime for key stats/takeaways
      const env = Math.exp(-t * 10.5) * Math.min(1, t / 0.003);
      const overEnv = Math.exp(-t * 18);
      phase1 += (2 * Math.PI * 1046.5) / sampleRate; // C6
      phase2 += (2 * Math.PI * 1567.98) / sampleRate; // G6
      const chime =
        Math.sin(phase1) * 0.62 * env +
        Math.sin(phase2) * 0.28 * overEnv +
        Math.sin(phase1 * 2) * 0.16 * overEnv;
      sampleL = chime * 0.85;
      sampleR = chime * 0.82;
    }

    left[i] = Math.max(-1, Math.min(1, sampleL));
    right[i] = Math.max(-1, Math.min(1, sampleR));
  }

  const pair: [Float32Array, Float32Array] = [left, right];
  synthCache.set(key, pair);
  return pair;
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

/**
 * Plays a single royalty-free SFX asset immediately for auditioning or live preview sync.
 */
export function playSfxPreview(sfxId: SfxId | string, volume = 0.6): void {
  if (isCustomSfxId(sfxId)) return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // ignore autoplay block
    });
  }
  const sr = ctx.sampleRate || 48000;
  const [left, right] = synthesizeSfxStereo(sfxId as SfxId, sr);
  const buffer = ctx.createBuffer(2, left.length, sr);
  buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
  buffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = Math.max(0.05, Math.min(1.5, volume)) * 0.85;
  src.connect(gain);
  gain.connect(ctx.destination);
  src.start();
}

export interface SfxAuditionHandle {
  stop: () => void;
  durationSec: number;
  startCtxTime: number;
  offsetSec: number;
  loop: boolean;
  ctx: AudioContext;
}

const waveformCache = new Map<string, number[]>();

/**
 * Extracts normalized peak amplitude bars (0..1) directly from the real synthesized
 * stereo waveform for crisp high-DPI waveform previews.
 */
export function getSfxWaveformPeaks(sfxId: SfxId, barCount = 72): number[] {
  const key = `${sfxId}:${barCount}`;
  const cached = waveformCache.get(key);
  if (cached) return cached;

  const [left, right] = synthesizeSfxStereo(sfxId, 24000);
  const total = left.length;
  const count = Math.max(12, Math.min(240, Math.round(barCount)));
  const blockSize = Math.max(1, Math.floor(total / count));
  const raw: number[] = [];
  let maxPeak = 0.001;

  for (let b = 0; b < count; b += 1) {
    const start = b * blockSize;
    const end = b === count - 1 ? total : Math.min(total, start + blockSize);
    let peak = 0;
    for (let i = start; i < end; i += 1) {
      const amp = Math.max(Math.abs(left[i]), Math.abs(right[i]));
      if (amp > peak) peak = amp;
    }
    raw.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  const normalized = raw.map((v) => Math.max(0.06, Math.min(1, v / maxPeak)));
  waveformCache.set(key, normalized);
  return normalized;
}

/**
 * Plays an SFX asset with exact offset seeking, optional looping, and a live stop handle
 * so the waveform preview modal can animate a real-time playhead.
 */
export function playSfxAudition(
  sfxId: SfxId,
  options: {
    volume?: number;
    offsetSec?: number;
    loop?: boolean;
    onEnded?: () => void;
  } = {}
): SfxAuditionHandle | null {
  const ctx = getSharedAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // ignore autoplay block
    });
  }

  const sr = ctx.sampleRate || 48000;
  const [left, right] = synthesizeSfxStereo(sfxId, sr);
  const buffer = ctx.createBuffer(2, left.length, sr);
  buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
  buffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1);

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const loop = Boolean(options.loop);
  src.loop = loop;

  const gain = ctx.createGain();
  gain.gain.value = Math.max(0.05, Math.min(1, options.volume ?? 0.6)) * 0.85;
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

function encodeStereoWav(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Blob {
  const numFrames = left.length;
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    // Soft tanh limiter so stacked riser+pop never clips
    const l = Math.tanh(left[i]);
    const r = Math.tanh(right[i]);
    view.setInt16(offset, Math.round(Math.max(-1, Math.min(1, l)) * 32767), true);
    view.setInt16(offset + 2, Math.round(Math.max(-1, Math.min(1, r)) * 32767), true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Renders the synced SFX cues (+ optional narration voiceover blob) into a single
 * 44.1 kHz stereo 16-bit WAV blob ready to be mixed cleanly by FFmpeg on export.
 */
export async function buildOverlayAudioWav(options: {
  voiceBlob: Blob | null;
  cues: SfxCue[];
  durationSec: number;
  sfxVolume: number;
}): Promise<Blob | null> {
  const { voiceBlob, cues, durationSec, sfxVolume } = options;
  const hasVoice = Boolean(voiceBlob && voiceBlob.size > 0);
  const hasSfx = Array.isArray(cues) && cues.length > 0;
  if (!hasVoice && !hasSfx) return null;
  if (hasVoice && !hasSfx) return voiceBlob;

  const sampleRate = 44100;
  const safeDur = Math.max(1, Math.min(125, durationSec || 30));
  const totalSamples = Math.round(safeDur * sampleRate);
  const mixL = new Float32Array(totalSamples);
  const mixR = new Float32Array(totalSamples);

  // Layer optional narration voiceover first
  if (hasVoice && voiceBlob) {
    try {
      const ctx = getSharedAudioContext();
      if (ctx) {
        const raw = await voiceBlob.arrayBuffer();
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        const ratio = decoded.sampleRate / sampleRate;
        const ch0 = decoded.getChannelData(0);
        const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : ch0;
        const copyLen = Math.min(totalSamples, Math.floor(decoded.length / ratio));
        for (let i = 0; i < copyLen; i += 1) {
          const srcIdx = Math.min(decoded.length - 1, Math.floor(i * ratio));
          mixL[i] += ch0[srcIdx];
          mixR[i] += ch1[srcIdx];
        }
      }
    } catch {
      // If voice decoding fails, still return SFX track safely
    }
  }

  // Layer every synced riser, whoosh, and pop cue at its exact timestamp
  const safeVol = Math.max(0.05, Math.min(1, sfxVolume)) * 0.85;
  for (const cue of cues) {
    if (cue.muted || isCustomSfxId(cue.sfxId)) continue;
    const startIdx = Math.max(0, Math.round(cue.triggerSec * sampleRate));
    if (startIdx >= totalSamples) continue;
    const [sL, sR] = synthesizeSfxStereo(cue.sfxId as SfxId, sampleRate);
    const endIdx = Math.min(totalSamples, startIdx + sL.length);
    for (let i = startIdx; i < endIdx; i += 1) {
      mixL[i] += sL[i - startIdx] * safeVol;
      mixR[i] += sR[i - startIdx] * safeVol;
    }
  }

  return encodeStereoWav(mixL, mixR, sampleRate);
}
