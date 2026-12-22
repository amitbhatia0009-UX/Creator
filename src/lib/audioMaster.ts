import { AUDIO_PRESET_OPTIONS, type AudioPreset } from '../types';

export interface LiveAudioChain {
  applyPreset: (preset: AudioPreset) => void;
  resume: () => Promise<boolean>;
  isRunning: () => boolean;
  dispose: () => void;
}

const elementChains = new WeakMap<HTMLMediaElement, LiveAudioChain>();

export function getExistingAudioChain(mediaEl: HTMLMediaElement): LiveAudioChain | null {
  return elementChains.get(mediaEl) ?? null;
}

export function getOrCreateAudioChain(mediaEl: HTMLMediaElement): LiveAudioChain | null {
  const existing = elementChains.get(mediaEl);
  if (existing) return existing;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(mediaEl);

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 80;

    const warmth = ctx.createBiquadFilter();
    warmth.type = 'peaking';
    warmth.frequency.value = 240;
    warmth.Q.value = 1.0;
    warmth.gain.value = 0;

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3200;
    presence.Q.value = 1.1;
    presence.gain.value = 0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.16;
    compressor.threshold.value = -20;

    const makeup = ctx.createGain();
    makeup.gain.value = 1.0;

    source.connect(highpass);
    highpass.connect(warmth);
    warmth.connect(presence);
    presence.connect(compressor);
    compressor.connect(makeup);
    makeup.connect(ctx.destination);

    const applyPreset = (presetId: AudioPreset) => {
      const cfg =
        AUDIO_PRESET_OPTIONS.find((p) => p.id === presetId) ?? AUDIO_PRESET_OPTIONS[0];
      if (cfg.id === 'off') {
        highpass.frequency.value = 10;
        warmth.gain.value = 0;
        presence.gain.value = 0;
        compressor.threshold.value = 0;
        compressor.ratio.value = 1;
        makeup.gain.value = 1;
      } else {
        highpass.frequency.value = cfg.highpassHz;
        warmth.gain.value = cfg.warmthDb;
        presence.gain.value = cfg.presenceDb;
        compressor.threshold.value = cfg.thresholdDb;
        compressor.ratio.value = cfg.id === 'noisy_room' ? 6 : 4;
        makeup.gain.value = cfg.gainBoost;
      }
    };

    const chain: LiveAudioChain = {
      applyPreset,
      resume: async () => {
        try {
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }
          return ctx.state === 'running';
        } catch (err) {
          console.warn('Could not resume AudioContext:', err);
          return false;
        }
      },
      isRunning: () => ctx.state === 'running',
      dispose: () => {
        void ctx.close();
        elementChains.delete(mediaEl);
      },
    };

    elementChains.set(mediaEl, chain);
    return chain;
  } catch (error) {
    console.warn('Web Audio mastering chain unavailable:', error);
    return null;
  }
}

function encodeWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length * channels * 2 + 44;
  const out = new ArrayBuffer(length);
  const view = new DataView(out);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(off + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, length - 8, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, length - 44, true);

  let offset = 44;
  for (let i = 0; i < buffer.length; i += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

// Offline render enhanced studio-mastered WAV from a video/audio blob URL
export async function renderEnhancedWav(mediaUrl: string, presetId: AudioPreset): Promise<Blob> {
  const response = await fetch(mediaUrl);
  const arrayBuffer = await response.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();
  const decoded = await decodeCtx.decodeAudioData(arrayBuffer);
  await decodeCtx.close();

  const maxFrames = Math.min(decoded.length, decoded.sampleRate * 60);
  const offline = new OfflineAudioContext(
    Math.min(2, decoded.numberOfChannels),
    maxFrames,
    decoded.sampleRate
  );

  const source = offline.createBufferSource();
  source.buffer = decoded;

  const cfg = AUDIO_PRESET_OPTIONS.find((p) => p.id === presetId) ?? AUDIO_PRESET_OPTIONS[0];
  const highpass = offline.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = cfg.id === 'off' ? 10 : cfg.highpassHz;

  const warmth = offline.createBiquadFilter();
  warmth.type = 'peaking';
  warmth.frequency.value = 240;
  warmth.Q.value = 1;
  warmth.gain.value = cfg.warmthDb;

  const presence = offline.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 3200;
  presence.Q.value = 1.1;
  presence.gain.value = cfg.presenceDb;

  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = cfg.id === 'off' ? 0 : cfg.thresholdDb;
  compressor.ratio.value = cfg.id === 'off' ? 1 : 4;
  compressor.knee.value = 18;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.16;

  const gain = offline.createGain();
  gain.gain.value = cfg.gainBoost;

  source.connect(highpass);
  highpass.connect(warmth);
  warmth.connect(presence);
  presence.connect(compressor);
  compressor.connect(gain);
  gain.connect(offline.destination);

  source.start(0);
  const rendered = await offline.startRendering();
  return encodeWav(rendered);
}
