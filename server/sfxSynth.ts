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

export interface ServerSfxCueInput {
  sfxId: string;
  triggerSec: number;
}

const SFX_DURATIONS: Record<SfxId, number> = {
  riser_cinematic: 1.05,
  riser_tension: 0.85,
  riser_reverse: 0.65,
  whoosh_clean: 0.36,
  whoosh_deep: 0.52,
  whoosh_air: 0.4,
  pop_bubble: 0.14,
  pop_snap: 0.11,
  pop_ding: 0.32,
};

export function isValidSfxId(value: unknown): value is SfxId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SFX_DURATIONS, value);
}

function createNoiseGen(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

const synthCache = new Map<string, [Float32Array, Float32Array]>();

function synthesizeSfxStereo(sfxId: SfxId, sampleRate: number): [Float32Array, Float32Array] {
  const key = `${sfxId}:${sampleRate}`;
  const cached = synthCache.get(key);
  if (cached) return cached;

  const durationSec = SFX_DURATIONS[sfxId];
  const length = Math.max(256, Math.round(durationSec * sampleRate));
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
    const p = i / (length - 1);
    let sampleL = 0;
    let sampleR = 0;

    if (sfxId === 'riser_cinematic') {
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
      const env = Math.pow(p, 3.0) * (p > 0.93 ? (1 - p) / 0.07 : 1);
      const nL = rand();
      const nR = rand();
      const alpha = 0.08 + 0.5 * p;
      lpL += alpha * (nL - lpL);
      lpR += alpha * (nR - lpR);
      sampleL = (nL - lpL * 0.7) * env * 0.9;
      sampleR = (nR - lpR * 0.7) * env * 0.9;
    } else if (sfxId === 'whoosh_clean') {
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
      const env = Math.exp(-t * 28) * Math.min(1, t / 0.004);
      const freq = 260 + 520 * Math.exp(-t * 36);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const body = Math.sin(phase1) + 0.18 * Math.sin(phase1 * 2);
      sampleL = body * env * 0.9;
      sampleR = body * env * 0.9;
    } else if (sfxId === 'pop_snap') {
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
      const env = Math.exp(-t * 10.5) * Math.min(1, t / 0.003);
      const overEnv = Math.exp(-t * 18);
      phase1 += (2 * Math.PI * 1046.5) / sampleRate;
      phase2 += (2 * Math.PI * 1567.98) / sampleRate;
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

/**
 * Synthesizes requested SFX cues directly into a 44.1 kHz stereo 16-bit WAV Buffer
 * on the server so clients never upload 10–21 MB uncompressed WAV tracks.
 */
export function renderSfxTrackWav(
  rawCues: unknown,
  durationSec: number,
  sfxVolume = 0.6
): Buffer | null {
  if (!Array.isArray(rawCues) || rawCues.length === 0) return null;

  const validCues: Array<{ sfxId: SfxId; triggerSec: number }> = [];
  for (const item of rawCues.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as ServerSfxCueInput;
    if (!isValidSfxId(candidate.sfxId)) continue;
    const t = Number(candidate.triggerSec);
    if (!Number.isFinite(t) || t < 0 || t > 130) continue;
    validCues.push({ sfxId: candidate.sfxId, triggerSec: t });
  }
  if (validCues.length === 0) return null;

  const sampleRate = 44100;
  const safeDur = Math.max(1, Math.min(125, Number(durationSec) || 30));
  const totalFrames = Math.round(safeDur * sampleRate);
  const mixL = new Float32Array(totalFrames);
  const mixR = new Float32Array(totalFrames);
  const safeVol = Math.max(0.05, Math.min(1, Number(sfxVolume) || 0.6)) * 0.85;

  for (const cue of validCues) {
    const startIdx = Math.max(0, Math.round(cue.triggerSec * sampleRate));
    if (startIdx >= totalFrames) continue;
    const [sL, sR] = synthesizeSfxStereo(cue.sfxId, sampleRate);
    const endIdx = Math.min(totalFrames, startIdx + sL.length);
    for (let i = startIdx; i < endIdx; i += 1) {
      mixL[i] += sL[i - startIdx] * safeVol;
      mixR[i] += sR[i - startIdx] * safeVol;
    }
  }

  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = totalFrames * numChannels * bytesPerSample;
  const buf = Buffer.allocUnsafe(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * numChannels * bytesPerSample, 28);
  buf.writeUInt16LE(numChannels * bytesPerSample, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < totalFrames; i += 1) {
    const l = Math.tanh(mixL[i]);
    const r = Math.tanh(mixR[i]);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l)) * 32767), offset);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r)) * 32767), offset + 2);
    offset += 4;
  }

  return buf;
}
