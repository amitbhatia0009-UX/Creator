import type { AudioPreset, CaptionSegment, CaptionStyle, VideoFitMode } from '../types';

export interface ServerRenderOptions {
  sourceBlob: Blob;
  voiceBlob?: Blob | null;
  width: number;
  height: number;
  startSec: number;
  durationSec: number;
  focalX: number;
  focalY: number;
  fitMode: VideoFitMode;
  audioPreset: AudioPreset;
  burnCaptions: boolean;
  captionStyle?: Pick<
    CaptionStyle,
    'fontSize' | 'textColor' | 'accentColor' | 'preset' | 'alignment' | 'verticalOffset' | 'brandWatermark'
  >;
  captions?: CaptionSegment[];
}

export interface ServerRenderResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  durationSec: number;
  hasAudio: boolean;
}

const MAX_SOURCE_BYTES = 75 * 1024 * 1024;
const MAX_VOICE_BYTES = 14 * 1024 * 1024;

/**
 * Packs metadata JSON, optional caption voiceover bytes, and source video bytes
 * into a single binary payload for POST /api/video/render (ffmpeg exact MP4 export).
 */
export async function renderReelViaServer(options: ServerRenderOptions): Promise<ServerRenderResult> {
  if (!options.sourceBlob || options.sourceBlob.size === 0) {
    throw new Error('Source video file is empty.');
  }
  if (options.sourceBlob.size > MAX_SOURCE_BYTES) {
    throw new Error('Source video exceeds the 75 MB server render limit.');
  }

  const metaPayload = {
    width: options.width,
    height: options.height,
    startSec: Math.max(0, options.startSec || 0),
    durationSec: Math.max(1, Math.min(120, options.durationSec || 30)),
    focalX: Math.max(0, Math.min(100, options.focalX ?? 50)),
    focalY: Math.max(0, Math.min(100, options.focalY ?? 45)),
    fitMode: options.fitMode || 'contain_blur',
    audioPreset: options.audioPreset || 'studio_voice',
    burnCaptions: Boolean(options.burnCaptions),
    captionStyle: options.captionStyle
      ? {
          fontSize: options.captionStyle.fontSize,
          textColor: options.captionStyle.textColor,
          accentColor: options.captionStyle.accentColor,
          preset: options.captionStyle.preset,
          alignment: options.captionStyle.alignment,
          verticalOffset: options.captionStyle.verticalOffset,
          brandWatermark: options.captionStyle.brandWatermark || '',
        }
      : undefined,
    captions: options.burnCaptions && Array.isArray(options.captions)
      ? options.captions.map((c) => ({
          startSec: c.startSec,
          endSec: c.endSec,
          text: c.text,
          emphasisWord: c.emphasisWord || '',
        }))
      : [],
  };

  const metaBytes = new TextEncoder().encode(JSON.stringify(metaPayload));
  const voiceBytes =
    options.voiceBlob && options.voiceBlob.size > 0 && options.voiceBlob.size <= MAX_VOICE_BYTES
      ? new Uint8Array(await options.voiceBlob.arrayBuffer())
      : new Uint8Array(0);
  const sourceBytes = new Uint8Array(await options.sourceBlob.arrayBuffer());

  const totalSize = 4 + metaBytes.byteLength + 4 + voiceBytes.byteLength + sourceBytes.byteLength;
  const payload = new Uint8Array(totalSize);
  const view = new DataView(payload.buffer);

  view.setUint32(0, metaBytes.byteLength, false);
  payload.set(metaBytes, 4);

  const voiceLenOffset = 4 + metaBytes.byteLength;
  view.setUint32(voiceLenOffset, voiceBytes.byteLength, false);
  if (voiceBytes.byteLength > 0) {
    payload.set(voiceBytes, voiceLenOffset + 4);
  }
  payload.set(sourceBytes, voiceLenOffset + 4 + voiceBytes.byteLength);

  const res = await fetch('/api/video/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: payload,
  });

  if (!res.ok) {
    let errMsg = `Server render failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson?.error) errMsg = errJson.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(errMsg);
  }

  const rawMp4 = await res.blob();
  if (rawMp4.size === 0) {
    throw new Error('Rendered MP4 was empty.');
  }

  const parsedDur = Number(res.headers.get('X-Render-Duration'));
  const parsedW = Number(res.headers.get('X-Render-Width'));
  const parsedH = Number(res.headers.get('X-Render-Height'));
  const hasAudio = res.headers.get('X-Render-Has-Audio') === 'true';

  return {
    blob: new Blob([rawMp4], { type: 'video/mp4' }),
    mimeType: 'video/mp4',
    width: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : options.width,
    height: Number.isFinite(parsedH) && parsedH > 0 ? parsedH : options.height,
    durationSec:
      Number.isFinite(parsedDur) && parsedDur > 0
        ? Math.max(1, Math.round(parsedDur))
        : Math.max(1, Math.round(options.durationSec)),
    hasAudio,
  };
}

export interface ServerCardRenderOptions {
  thumbnailUrl?: string;
  voiceBlob?: Blob | null;
  width: number;
  height: number;
  durationSec: number;
  focalX: number;
  focalY: number;
  fitMode: VideoFitMode;
  burnCaptions: boolean;
  captionStyle?: Pick<
    CaptionStyle,
    'fontSize' | 'textColor' | 'accentColor' | 'preset' | 'alignment' | 'verticalOffset' | 'brandWatermark'
  >;
  captions?: CaptionSegment[];
}

/**
 * Fast exact server-side MP4 renderer for YouTube/sample reels without an attached local video file.
 * Guarantees full duration, uncropped framing (contain_blur by default), optional captions,
 * and clearly audible stereo ambient music (+ optional caption voiceover).
 */
export async function renderCardViaServer(options: ServerCardRenderOptions): Promise<ServerRenderResult> {
  const metaPayload = {
    thumbnailUrl: options.thumbnailUrl || '',
    width: options.width,
    height: options.height,
    durationSec: Math.max(3, Math.min(120, options.durationSec || 30)),
    focalX: Math.max(0, Math.min(100, options.focalX ?? 50)),
    focalY: Math.max(0, Math.min(100, options.focalY ?? 45)),
    fitMode: options.fitMode || 'contain_blur',
    burnCaptions: Boolean(options.burnCaptions),
    captionStyle: options.captionStyle
      ? {
          fontSize: options.captionStyle.fontSize,
          textColor: options.captionStyle.textColor,
          accentColor: options.captionStyle.accentColor,
          preset: options.captionStyle.preset,
          alignment: options.captionStyle.alignment,
          verticalOffset: options.captionStyle.verticalOffset,
          brandWatermark: options.captionStyle.brandWatermark || '',
        }
      : undefined,
    captions:
      options.burnCaptions && Array.isArray(options.captions)
        ? options.captions.map((c) => ({
            startSec: c.startSec,
            endSec: c.endSec,
            text: c.text,
            emphasisWord: c.emphasisWord || '',
          }))
        : [],
  };

  const metaBytes = new TextEncoder().encode(JSON.stringify(metaPayload));
  const voiceBytes =
    options.voiceBlob && options.voiceBlob.size > 0 && options.voiceBlob.size <= MAX_VOICE_BYTES
      ? new Uint8Array(await options.voiceBlob.arrayBuffer())
      : new Uint8Array(0);

  const totalSize = 4 + metaBytes.byteLength + 4 + voiceBytes.byteLength;
  const payload = new Uint8Array(totalSize);
  const view = new DataView(payload.buffer);
  view.setUint32(0, metaBytes.byteLength, false);
  payload.set(metaBytes, 4);

  const voiceLenOffset = 4 + metaBytes.byteLength;
  view.setUint32(voiceLenOffset, voiceBytes.byteLength, false);
  if (voiceBytes.byteLength > 0) {
    payload.set(voiceBytes, voiceLenOffset + 4);
  }

  const res = await fetch('/api/video/render-card', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: payload,
  });

  if (!res.ok) {
    let errMsg = `Server video render failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson?.error) errMsg = errJson.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(errMsg);
  }

  const rawMp4 = await res.blob();
  if (rawMp4.size === 0) {
    throw new Error('Rendered MP4 was empty.');
  }

  const parsedDur = Number(res.headers.get('X-Render-Duration'));
  const parsedW = Number(res.headers.get('X-Render-Width'));
  const parsedH = Number(res.headers.get('X-Render-Height'));
  const hasAudio = res.headers.get('X-Render-Has-Audio') === 'true';

  return {
    blob: new Blob([rawMp4], { type: 'video/mp4' }),
    mimeType: 'video/mp4',
    width: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : options.width,
    height: Number.isFinite(parsedH) && parsedH > 0 ? parsedH : options.height,
    durationSec:
      Number.isFinite(parsedDur) && parsedDur > 0
        ? Math.max(1, Math.round(parsedDur))
        : Math.max(1, Math.round(options.durationSec)),
    hasAudio,
  };
}

