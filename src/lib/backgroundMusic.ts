export type BuiltinMusicTrackId =
  | 'lofi_chill'
  | 'upbeat_pop'
  | 'trap_pulse'
  | 'ambient_focus'
  | 'corporate_tech'
  | 'acoustic_glow'
  | 'synthwave_night'
  | 'cinematic_rise';

export type CustomMusicTrackId = `custom:${string}`;

export type MusicTrackId = 'none' | BuiltinMusicTrackId | CustomMusicTrackId;

export function isCustomMusicId(trackId: string | undefined | null): trackId is CustomMusicTrackId {
  return typeof trackId === 'string' && trackId.startsWith('custom:') && trackId.length > 7;
}

export function stripCustomMusicPrefix(trackId: string): string {
  return trackId.startsWith('custom:') ? trackId.slice(7) : trackId;
}

export type MusicGenre =
  | 'Lo-Fi'
  | 'Upbeat'
  | 'Hip-Hop'
  | 'Ambient'
  | 'Tech'
  | 'Indie'
  | 'Electronic'
  | 'Cinematic';

export type DuckSmoothness = 'fast' | 'balanced' | 'smooth';

export interface MusicTrackMeta {
  id: BuiltinMusicTrackId;
  title: string;
  genre: MusicGenre;
  bpm: number;
  mood: string;
  accentColor: string;
  loopBars: number;
}

export const MUSIC_LIBRARY: MusicTrackMeta[] = [
  {
    id: 'lofi_chill',
    title: 'Midnight Lo-Fi',
    genre: 'Lo-Fi',
    bpm: 82,
    mood: 'Warm boom-bap chords',
    accentColor: '#8B5CF6',
    loopBars: 2,
  },
  {
    id: 'upbeat_pop',
    title: 'Bright Pop Drive',
    genre: 'Upbeat',
    bpm: 118,
    mood: 'Energetic four-on-the-floor',
    accentColor: '#F59E0B',
    loopBars: 2,
  },
  {
    id: 'trap_pulse',
    title: '808 Hook Pulse',
    genre: 'Hip-Hop',
    bpm: 132,
    mood: 'Sub bass & crisp hi-hats',
    accentColor: '#EF4444',
    loopBars: 2,
  },
  {
    id: 'ambient_focus',
    title: 'Warm Ambient Pad',
    genre: 'Ambient',
    bpm: 72,
    mood: 'Calm stereo swell & chimes',
    accentColor: '#06B6D4',
    loopBars: 2,
  },
  {
    id: 'corporate_tech',
    title: 'Clean Tech Arp',
    genre: 'Tech',
    bpm: 110,
    mood: 'Modern muted pluck groove',
    accentColor: '#2563EB',
    loopBars: 2,
  },
  {
    id: 'acoustic_glow',
    title: 'Golden Hour Groove',
    genre: 'Indie',
    bpm: 96,
    mood: 'Sunny plucked chords & shaker',
    accentColor: '#10B981',
    loopBars: 2,
  },
  {
    id: 'synthwave_night',
    title: 'Neon Synthwave',
    genre: 'Electronic',
    bpm: 108,
    mood: 'Retro pulsing bass & synths',
    accentColor: '#EC4899',
    loopBars: 2,
  },
  {
    id: 'cinematic_rise',
    title: 'Dramatic Build',
    genre: 'Cinematic',
    bpm: 90,
    mood: 'Deep tension pulse & strings',
    accentColor: '#4F46E5',
    loopBars: 2,
  },
];

export const MUSIC_GENRE_OPTIONS: Array<'All' | MusicGenre> = [
  'All',
  'Lo-Fi',
  'Upbeat',
  'Hip-Hop',
  'Tech',
  'Ambient',
  'Indie',
  'Electronic',
  'Cinematic',
];

export interface ReelMusicPrefs {
  trackId: MusicTrackId;
  duckingEnabled: boolean;
  duckLevel: number; // 0.05 to 0.90 (fraction of volume while voice plays)
  duckSmoothness: DuckSmoothness;
}

export const DEFAULT_MUSIC_PREFS: ReelMusicPrefs = {
  trackId: 'none',
  duckingEnabled: true,
  duckLevel: 0.28,
  duckSmoothness: 'balanced',
};

const MUSIC_PREFS_STORAGE_KEY = 'reel_creator_music_prefs_v1';

const VALID_TRACK_IDS = new Set<MusicTrackId>([
  'none',
  ...MUSIC_LIBRARY.map((t) => t.id),
]);

export function getMusicTrackMeta(trackId: MusicTrackId): MusicTrackMeta | null {
  if (trackId === 'none' || isCustomMusicId(trackId)) return null;
  return MUSIC_LIBRARY.find((t) => t.id === trackId) ?? null;
}

export function getDuckAttackMs(smoothness: DuckSmoothness): number {
  if (smoothness === 'fast') return 60;
  if (smoothness === 'smooth') return 420;
  return 180;
}

function readAllMusicPrefs(): Record<string, Partial<ReelMusicPrefs>> {
  try {
    const raw = window.localStorage.getItem(MUSIC_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readReelMusicPrefs(reelId: string): ReelMusicPrefs {
  if (!reelId) return { ...DEFAULT_MUSIC_PREFS };
  const saved = readAllMusicPrefs()[reelId];
  if (!saved) return { ...DEFAULT_MUSIC_PREFS };
  const trackId: MusicTrackId =
    saved.trackId && (VALID_TRACK_IDS.has(saved.trackId) || isCustomMusicId(saved.trackId))
      ? saved.trackId
      : DEFAULT_MUSIC_PREFS.trackId;
  const duckLevel =
    typeof saved.duckLevel === 'number' && Number.isFinite(saved.duckLevel)
      ? Math.max(0.05, Math.min(0.9, saved.duckLevel))
      : DEFAULT_MUSIC_PREFS.duckLevel;
  const duckSmoothness: DuckSmoothness =
    saved.duckSmoothness === 'fast' ||
    saved.duckSmoothness === 'balanced' ||
    saved.duckSmoothness === 'smooth'
      ? saved.duckSmoothness
      : DEFAULT_MUSIC_PREFS.duckSmoothness;
  return {
    trackId,
    duckingEnabled:
      typeof saved.duckingEnabled === 'boolean'
        ? saved.duckingEnabled
        : DEFAULT_MUSIC_PREFS.duckingEnabled,
    duckLevel,
    duckSmoothness,
  };
}

export function writeReelMusicPrefs(reelId: string, prefs: ReelMusicPrefs): void {
  if (!reelId) return;
  try {
    const all = readAllMusicPrefs();
    all[reelId] = prefs;
    window.localStorage.setItem(MUSIC_PREFS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

// --- Web Audio Royalty-Free Beat Loop Synthesizer ---

let sharedPlaybackCtx: AudioContext | null = null;
function getPlaybackCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedPlaybackCtx) sharedPlaybackCtx = new Ctx();
  return sharedPlaybackCtx;
}

const bufferCache = new Map<BuiltinMusicTrackId, AudioBuffer>();
let cachedNoiseBuffer: AudioBuffer | null = null;

function createNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, sr * 2, sr);
  const data = buf.getChannelData(0);
  let seed = 1337;
  for (let i = 0; i < data.length; i += 1) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 1073741824) - 1;
  }
  return buf;
}

function scheduleKick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  gainAmt: number,
  startFreq = 138,
  endFreq = 42,
  decay = 0.24
) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(startFreq, time);
  osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), time + 0.085);
  g.gain.setValueAtTime(gainAmt, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + decay);
  osc.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + decay + 0.02);
}

function scheduleSnare(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  gainAmt: number,
  toneFreq = 185,
  hpFreq = 900,
  decay = 0.16
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(hpFreq, time);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(gainAmt, time);
  ng.gain.exponentialRampToValueAtTime(0.001, time + decay);
  src.connect(filter);
  filter.connect(ng);
  ng.connect(dest);
  src.start(time);
  src.stop(time + decay + 0.02);

  if (toneFreq > 0) {
    const osc = ctx.createOscillator();
    const tg = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(toneFreq, time);
    osc.frequency.exponentialRampToValueAtTime(toneFreq * 0.6, time + 0.08);
    tg.gain.setValueAtTime(gainAmt * 0.45, time);
    tg.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    osc.connect(tg);
    tg.connect(dest);
    osc.start(time);
    osc.stop(time + 0.1);
  }
}

function scheduleHat(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  gainAmt: number,
  decay = 0.045,
  hpFreq = 6200
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(hpFreq, time);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gainAmt, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + decay);
  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(time);
  src.stop(time + decay + 0.01);
}

function scheduleTone(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  freq: number,
  dur: number,
  gainAmt: number,
  type: OscillatorType = 'triangle',
  cutoff = 3000,
  attack = 0.015
) {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff, time);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(gainAmt, time + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, time + Math.max(attack + 0.02, dur));
  osc.connect(filter);
  filter.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.04);
}

function scheduleChord(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  freqs: number[],
  dur: number,
  gainAmt: number,
  type: OscillatorType = 'sine',
  cutoff = 1800,
  attack = 0.08
) {
  const perNote = gainAmt / Math.max(1, freqs.length);
  freqs.forEach((f, idx) => {
    const detune = (idx % 2 === 0 ? -1 : 1) * 0.4;
    scheduleTone(ctx, dest, time, f + detune, dur, perNote, type, cutoff, attack);
  });
}

async function renderTrackLoopBuffer(
  trackId: BuiltinMusicTrackId
): Promise<AudioBuffer | null> {
  const cached = bufferCache.get(trackId);
  if (cached) return cached;

  const meta = getMusicTrackMeta(trackId);
  if (!meta) return null;

  const sr = 44100;
  const beatDur = 60 / meta.bpm;
  const totalBeats = meta.loopBars * 4;
  const loopDur = totalBeats * beatDur;
  const frameCount = Math.round(sr * loopDur);

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const off = new OfflineCtx(2, frameCount, sr);
  const master = off.createGain();
  master.gain.setValueAtTime(0.72, 0);

  const comp = off.createDynamicsCompressor();
  comp.threshold.setValueAtTime(-14, 0);
  comp.ratio.setValueAtTime(3.2, 0);
  comp.attack.setValueAtTime(0.01, 0);
  comp.release.setValueAtTime(0.16, 0);

  master.connect(comp);
  comp.connect(off.destination);

  const noiseBuf = createNoiseBuffer(off);
  cachedNoiseBuffer = noiseBuf;

  const b = (beat: number) => beat * beatDur;

  if (trackId === 'lofi_chill') {
    const chords = [
      [220, 261.63, 329.63, 392.0], // Am7
      [196, 246.94, 293.66, 369.99], // Gmaj7
    ];
    chords.forEach((c, i) => {
      scheduleChord(off, master, b(i * 4), c, beatDur * 3.9, 0.34, 'triangle', 1200, 0.1);
      scheduleTone(off, master, b(i * 4), c[0] / 2, beatDur * 3.8, 0.22, 'sine', 380, 0.05);
    });
    for (let bar = 0; bar < 2; bar += 1) {
      const o = bar * 4;
      scheduleKick(off, master, b(o), 0.52, 118, 42, 0.28);
      scheduleKick(off, master, b(o + 2.5), 0.42, 110, 40, 0.22);
      scheduleSnare(off, master, noiseBuf, b(o + 1), 0.2, 175, 850, 0.15);
      scheduleSnare(off, master, noiseBuf, b(o + 3), 0.2, 170, 850, 0.15);
      for (let s = 0; s < 8; s += 1) {
        scheduleHat(off, master, noiseBuf, b(o + s * 0.5 + (s % 2 === 1 ? 0.06 : 0)), s % 2 === 0 ? 0.09 : 0.05, 0.04, 5200);
      }
    }
  } else if (trackId === 'upbeat_pop') {
    const chords = [
      [261.63, 329.63, 392.0], // C
      [220.0, 261.63, 329.63], // Am
    ];
    const arp = [523.25, 659.25, 783.99, 659.25, 440.0, 523.25, 659.25, 523.25];
    chords.forEach((c, i) => {
      scheduleChord(off, master, b(i * 4), c, beatDur * 3.8, 0.22, 'sawtooth', 1900, 0.04);
      for (let k = 0; k < 4; k += 1) {
        scheduleTone(off, master, b(i * 4 + k), c[0] / 2, beatDur * 0.48, 0.26, 'sawtooth', 620, 0.01);
      }
    });
    arp.forEach((f, i) => {
      scheduleTone(off, master, b(i), f, beatDur * 0.35, 0.11, 'triangle', 3200, 0.01);
    });
    for (let i = 0; i < 8; i += 1) {
      scheduleKick(off, master, b(i), 0.55, 148, 46, 0.2);
      if (i % 2 === 1) scheduleSnare(off, master, noiseBuf, b(i), 0.28, 220, 1200, 0.13);
      scheduleHat(off, master, noiseBuf, b(i + 0.5), 0.12, 0.055, 7400);
    }
  } else if (trackId === 'trap_pulse') {
    const bassNotes = [55.0, 55.0, 49.0, 65.41]; // A1, G1, C2
    scheduleKick(off, master, b(0), 0.68, 128, 36, 0.52);
    scheduleKick(off, master, b(1.5), 0.52, 122, 36, 0.38);
    scheduleKick(off, master, b(4), 0.68, 128, 34, 0.52);
    scheduleKick(off, master, b(6.5), 0.56, 120, 38, 0.38);
    bassNotes.forEach((f, i) => {
      scheduleTone(off, master, b(i * 2), f, beatDur * 1.6, 0.34, 'sine', 260, 0.02);
    });
    for (let bar = 0; bar < 2; bar += 1) {
      const o = bar * 4;
      scheduleSnare(off, master, noiseBuf, b(o + 2), 0.3, 210, 1400, 0.14);
      for (let h = 0; h < 16; h += 1) {
        const isRoll = bar === 1 && h >= 12;
        const t = b(o + h * 0.25);
        scheduleHat(off, master, noiseBuf, t, isRoll ? 0.11 : h % 2 === 0 ? 0.12 : 0.06, 0.032, 8200);
      }
    }
    [440, 523.25, 493.88, 392].forEach((f, i) => {
      scheduleTone(off, master, b(i * 2 + 0.5), f, beatDur * 0.8, 0.1, 'sine', 2800, 0.008);
    });
  } else if (trackId === 'ambient_focus') {
    const pads = [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G6
    ];
    pads.forEach((p, i) => {
      scheduleChord(off, master, b(i * 4), p, beatDur * 3.95, 0.34, 'sine', 1400, 0.55);
      scheduleTone(off, master, b(i * 4), p[0] / 2, beatDur * 3.9, 0.18, 'sine', 300, 0.45);
    });
    [523.25, 659.25, 783.99, 587.33].forEach((f, i) => {
      scheduleTone(off, master, b(i * 2 + 0.5), f, beatDur * 1.9, 0.075, 'sine', 3600, 0.04);
    });
  } else if (trackId === 'corporate_tech') {
    const seq = [293.66, 440.0, 587.33, 440.0, 329.63, 493.88, 659.25, 493.88];
    seq.forEach((f, i) => {
      scheduleTone(off, master, b(i), f, beatDur * 0.38, 0.12, 'triangle', 2200, 0.01);
      scheduleTone(off, master, b(i + 0.5), f * 1.5, beatDur * 0.25, 0.055, 'sine', 2800, 0.01);
    });
    scheduleChord(off, master, b(0), [146.83, 220.0, 293.66], beatDur * 3.9, 0.2, 'sine', 950, 0.12);
    scheduleChord(off, master, b(4), [164.81, 246.94, 329.63], beatDur * 3.9, 0.2, 'sine', 950, 0.12);
    for (let i = 0; i < 8; i += 1) {
      scheduleKick(off, master, b(i), 0.38, 125, 48, 0.16);
      scheduleHat(off, master, noiseBuf, b(i + 0.5), 0.09, 0.035, 7200);
      if (i % 2 === 1) scheduleSnare(off, master, noiseBuf, b(i), 0.16, 0, 1800, 0.08);
    }
  } else if (trackId === 'acoustic_glow') {
    const strumChords = [
      [196.0, 246.94, 293.66, 392.0], // G
      [220.0, 261.63, 329.63, 392.0], // Am7
    ];
    strumChords.forEach((c, bar) => {
      const o = bar * 4;
      [0, 1.5, 2.5, 3].forEach((offset) => {
        c.forEach((f, idx) => {
          scheduleTone(off, master, b(o + offset) + idx * 0.018, f, beatDur * 1.1, 0.07, 'triangle', 2000, 0.012);
        });
      });
      scheduleTone(off, master, b(o), c[0] / 2, beatDur * 3.8, 0.18, 'sine', 420, 0.04);
    });
    for (let i = 0; i < 8; i += 1) {
      if (i % 2 === 0) scheduleKick(off, master, b(i), 0.36, 115, 46, 0.18);
      else scheduleSnare(off, master, noiseBuf, b(i), 0.14, 180, 1200, 0.09);
      scheduleHat(off, master, noiseBuf, b(i + 0.5), 0.08, 0.045, 5800);
    }
  } else if (trackId === 'synthwave_night') {
    const bassSeq = [110, 110, 110, 110, 87.31, 87.31, 98.0, 98.0];
    bassSeq.forEach((f, i) => {
      scheduleTone(off, master, b(i), f, beatDur * 0.42, 0.22, 'sawtooth', 780, 0.008);
      scheduleTone(off, master, b(i + 0.5), f * 2, beatDur * 0.36, 0.14, 'sawtooth', 1100, 0.008);
    });
    scheduleChord(off, master, b(0), [220, 261.63, 329.63], beatDur * 3.9, 0.24, 'sawtooth', 1650, 0.16);
    scheduleChord(off, master, b(4), [174.61, 220, 261.63], beatDur * 3.9, 0.24, 'sawtooth', 1650, 0.16);
    for (let i = 0; i < 8; i += 1) {
      scheduleKick(off, master, b(i), 0.52, 140, 44, 0.2);
      if (i % 2 === 1) scheduleSnare(off, master, noiseBuf, b(i), 0.32, 195, 950, 0.24);
      scheduleHat(off, master, noiseBuf, b(i + 0.5), 0.09, 0.04, 6500);
    }
  } else if (trackId === 'cinematic_rise') {
    scheduleChord(off, master, b(0), [146.83, 220.0, 261.63, 329.63], beatDur * 3.9, 0.34, 'sawtooth', 980, 0.45);
    scheduleChord(off, master, b(4), [116.54, 174.61, 220.0, 293.66], beatDur * 3.9, 0.36, 'sawtooth', 1150, 0.45);
    for (let i = 0; i < 8; i += 1) {
      scheduleKick(off, master, b(i), 0.44, 105, 34, 0.32);
      scheduleTone(off, master, b(i + 0.5), 73.42, beatDur * 0.42, 0.18, 'triangle', 320, 0.02);
    }
  }

  const rendered = await off.startRendering();
  // Keep reference to prevent unused warning
  void cachedNoiseBuffer;
  bufferCache.set(trackId, rendered);
  return rendered;
}

const wavBlobCache = new Map<BuiltinMusicTrackId, Blob>();

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c += 1) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    for (let c = 0; c < numChannels; c += 1) {
      const sample = Math.max(-1, Math.min(1, channels[c][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/**
 * Renders a built-in library beat loop to a cached 16-bit PCM WAV Blob for server-side FFmpeg looping.
 * Uses OfflineAudioContext so it works cleanly regardless of audio autoplay state.
 */
export async function renderTrackToWavBlob(
  trackId: BuiltinMusicTrackId
): Promise<Blob | null> {
  const cached = wavBlobCache.get(trackId);
  if (cached) return cached;
  try {
    const buffer = await renderTrackLoopBuffer(trackId);
    if (!buffer) return null;
    const wav = audioBufferToWavBlob(buffer);
    wavBlobCache.set(trackId, wav);
    return wav;
  } catch {
    return null;
  }
}

/**
 * Resolves the exact audio Blob to send to server FFmpeg rendering for any musicTrackId:
 * - 'none' -> null
 * - 'custom:<id>' -> uploaded Blob via lookup callback
 * - built-in library track -> cached WAV loop matching the Studio preview beat exactly
 */
export async function resolveMusicBlobForExport(
  trackId: string | undefined | null,
  getCustomBlob?: (rawId: string) => Promise<Blob | null> | Blob | null
): Promise<Blob | null> {
  if (!trackId || trackId === 'none') return null;
  if (isCustomMusicId(trackId)) {
    if (!getCustomBlob) return null;
    const rawId = stripCustomMusicPrefix(trackId);
    try {
      return (await getCustomBlob(rawId)) ?? null;
    } catch {
      return null;
    }
  }
  if (VALID_TRACK_IDS.has(trackId as MusicTrackId)) {
    return renderTrackToWavBlob(trackId as BuiltinMusicTrackId);
  }
  return null;
}

export interface MusicPlaybackHandle {
  stop: () => void;
  setVolume: (vol: number, fadeMs?: number) => void;
}

export async function startMusicPlayback(
  trackId: MusicTrackId,
  options: { volume?: number; loop?: boolean } = {}
): Promise<MusicPlaybackHandle | null> {
  if (trackId === 'none' || isCustomMusicId(trackId)) return null;
  const ctx = getPlaybackCtx();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // autoplay might block outside user gesture
    }
  }

  const buffer = await renderTrackLoopBuffer(trackId);
  if (!buffer) return null;

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = options.loop !== false;

  const gain = ctx.createGain();
  const initialVol = Math.max(0, Math.min(1.5, options.volume ?? 0.35)) * 0.85;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, initialVol), ctx.currentTime + 0.08);

  src.connect(gain);
  gain.connect(ctx.destination);
  src.start();

  let stopped = false;
  return {
    setVolume: (vol: number, fadeMs = 180) => {
      if (stopped) return;
      const target = Math.max(0.0001, Math.min(1.5, vol) * 0.85);
      const now = ctx.currentTime;
      const durSec = Math.max(0.02, fadeMs / 1000);
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.linearRampToValueAtTime(target, now + durSec);
      } catch {
        // ignore audio param error
      }
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        const now = ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.linearRampToValueAtTime(0.0001, now + 0.06);
        src.stop(now + 0.08);
      } catch {
        // already stopped
      }
      window.setTimeout(() => {
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      }, 120);
    },
  };
}

/**
 * Plays a user-uploaded background music Blob smoothly with looping and fadeable ducking volume.
 * Uses an HTMLAudioElement backed by an object URL so large MP3/M4A/WAV files start instantaneously.
 */
export async function startCustomMusicPlayback(
  blob: Blob,
  options: { volume?: number; loop?: boolean } = {}
): Promise<MusicPlaybackHandle | null> {
  if (typeof window === 'undefined' || !blob || blob.size === 0) return null;

  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.loop = options.loop !== false;
  audio.preload = 'auto';

  // Use Web Audio gain node when possible so volume can reach up to 1.5x cleanly
  // Fallback safely to audio.volume (0..1) if AudioContext or MediaElementSource fails.
  const ctx = getPlaybackCtx();
  let gainNode: GainNode | null = null;
  let sourceNode: MediaElementAudioSourceNode | null = null;
  let currentVol = Math.max(0, Math.min(1.5, options.volume ?? 0.35));
  let fadeRaf = 0;

  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      sourceNode = ctx.createMediaElementSource(audio);
      gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(Math.max(0, currentVol), ctx.currentTime);
      sourceNode.connect(gainNode);
      gainNode.connect(ctx.destination);
      audio.volume = 1;
    } catch {
      gainNode = null;
      sourceNode = null;
      audio.volume = Math.max(0, Math.min(1, currentVol));
    }
  } else {
    audio.volume = Math.max(0, Math.min(1, currentVol));
  }

  let stopped = false;
  try {
    await audio.play();
  } catch {
    stopped = true;
    try {
      sourceNode?.disconnect();
      gainNode?.disconnect();
    } catch {
      // ignore
    }
    URL.revokeObjectURL(url);
    return null;
  }

  return {
    setVolume: (vol: number, fadeMs = 180) => {
      if (stopped) return;
      const target = Math.max(0, Math.min(1.5, vol));
      if (gainNode && ctx) {
        const now = ctx.currentTime;
        const durSec = Math.max(0.02, fadeMs / 1000);
        try {
          gainNode.gain.cancelScheduledValues(now);
          gainNode.gain.setValueAtTime(Math.max(0, gainNode.gain.value), now);
          gainNode.gain.linearRampToValueAtTime(target, now + durSec);
          currentVol = target;
          return;
        } catch {
          // fall through to element volume ramp
        }
      }
      if (fadeRaf) window.cancelAnimationFrame(fadeRaf);
      const startVol = audio.volume;
      const clampedTarget = Math.max(0, Math.min(1, target));
      const startTime = performance.now();
      const dur = Math.max(20, fadeMs);
      const step = (now: number) => {
        if (stopped) return;
        const t = Math.min(1, (now - startTime) / dur);
        audio.volume = startVol + (clampedTarget - startVol) * t;
        currentVol = audio.volume;
        if (t < 1) fadeRaf = window.requestAnimationFrame(step);
      };
      fadeRaf = window.requestAnimationFrame(step);
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      if (fadeRaf) window.cancelAnimationFrame(fadeRaf);
      try {
        audio.pause();
        audio.src = '';
      } catch {
        // ignore
      }
      try {
        sourceNode?.disconnect();
        gainNode?.disconnect();
      } catch {
        // ignore
      }
      URL.revokeObjectURL(url);
    },
  };
}
