import type { AudioPreset, CaptionSegment, CaptionStyle, VideoFitMode } from '../types';

export type ExportVideoFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi';

export interface ExportFormatOption {
  id: ExportVideoFormat;
  label: string;
  ext: ExportVideoFormat;
  mimeType: string;
  codecSummary: string;
  bestFor: string;
}

export const EXPORT_FORMAT_OPTIONS: ExportFormatOption[] = [
  {
    id: 'mp4',
    label: 'MP4',
    ext: 'mp4',
    mimeType: 'video/mp4',
    codecSummary: 'H.264 · AAC audio',
    bestFor: 'Best for Instagram, TikTok, Shorts & Windows/Mac',
  },
  {
    id: 'webm',
    label: 'WebM',
    ext: 'webm',
    mimeType: 'video/webm',
    codecSummary: 'VP8 · Opus audio',
    bestFor: 'Fast playback in Chrome, Edge & web embeds',
  },
  {
    id: 'mov',
    label: 'MOV',
    ext: 'mov',
    mimeType: 'video/quicktime',
    codecSummary: 'H.264 · AAC audio',
    bestFor: 'QuickTime, iPhone, Final Cut & Premiere',
  },
  {
    id: 'mkv',
    label: 'MKV',
    ext: 'mkv',
    mimeType: 'video/x-matroska',
    codecSummary: 'H.264 · AAC audio',
    bestFor: 'VLC Media Player & high-reliability archiving',
  },
  {
    id: 'avi',
    label: 'AVI',
    ext: 'avi',
    mimeType: 'video/x-msvideo',
    codecSummary: 'MPEG-4 · MP3 audio',
    bestFor: 'Legacy Windows Media Player & older PCs',
  },
];

export function normalizeExportFormat(raw: unknown): ExportVideoFormat {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (cleaned === 'webm' || cleaned === 'mov' || cleaned === 'mkv' || cleaned === 'avi') {
    return cleaned;
  }
  return 'mp4';
}

export function getExportFormatMeta(format: ExportVideoFormat): ExportFormatOption {
  return EXPORT_FORMAT_OPTIONS.find((opt) => opt.id === format) ?? EXPORT_FORMAT_OPTIONS[0];
}

export interface ServerRenderOptions {
  sourceBlob: Blob;
  voiceBlob?: Blob | null;
  overlayNoDuck?: boolean;
  sourceVolume?: number;
  voiceVolume?: number;
  musicVolume?: number;
  musicTrackId?: string;
  duckingEnabled?: boolean;
  duckLevel?: number;
  customMusicBlob?: Blob | null;
  customSfxBlob?: Blob | null;
  sfxCues?: Array<{ sfxId: string; triggerSec: number }>;
  sfxVolume?: number;
  backgroundBlob?: Blob | null;
  backgroundMediaType?: 'image' | 'video';
  width: number;
  height: number;
  startSec: number;
  durationSec: number;
  focalX: number;
  focalY: number;
  videoScale?: number;
  fitMode: VideoFitMode;
  audioPreset: AudioPreset;
  burnCaptions: boolean;
  format?: ExportVideoFormat;
  captionStyle?: Partial<CaptionStyle> &
    Pick<
      CaptionStyle,
      'fontSize' | 'textColor' | 'accentColor' | 'preset' | 'alignment' | 'verticalOffset' | 'brandWatermark'
    >;
  captions?: CaptionSegment[];
  onProgress?: (status: string) => void;
}

export interface ServerRenderResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  durationSec: number;
  hasAudio: boolean;
}

export const MAX_SOURCE_VIDEO_BYTES = 500 * 1024 * 1024;
const MAX_SOURCE_BYTES = MAX_SOURCE_VIDEO_BYTES;
const MAX_VOICE_BYTES = 25 * 1024 * 1024;
const MAX_BG_BYTES = 60 * 1024 * 1024;
const DIRECT_UPLOAD_LIMIT_BYTES = 12 * 1024 * 1024;
const UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;

function buildReelMetaObject(
  options: ServerRenderOptions,
  fmt: ExportVideoFormat,
  hasBackgroundMedia: boolean,
  bgMediaType: 'image' | 'video'
) {
  return {
    width: options.width,
    height: options.height,
    startSec: Math.max(0, options.startSec || 0),
    durationSec: Math.max(1, Math.min(120, options.durationSec || 30)),
    focalX: Math.max(0, Math.min(100, options.focalX ?? 50)),
    focalY: Math.max(0, Math.min(100, options.focalY ?? 45)),
    videoScale: Math.max(50, Math.min(300, options.videoScale ?? 100)),
    fitMode: options.fitMode || 'contain_blur',
    audioPreset: options.audioPreset || 'studio_voice',
    burnCaptions: Boolean(options.burnCaptions),
    format: fmt,
    overlayNoDuck: Boolean(options.overlayNoDuck),
    sourceVolume:
      typeof options.sourceVolume === 'number' && Number.isFinite(options.sourceVolume)
        ? Math.max(0, Math.min(1.5, options.sourceVolume))
        : undefined,
    voiceVolume:
      typeof options.voiceVolume === 'number' && Number.isFinite(options.voiceVolume)
        ? Math.max(0, Math.min(1.5, options.voiceVolume))
        : undefined,
    musicVolume:
      typeof options.musicVolume === 'number' && Number.isFinite(options.musicVolume)
        ? Math.max(0, Math.min(1.5, options.musicVolume))
        : undefined,
    musicTrackId:
      typeof options.musicTrackId === 'string' && options.musicTrackId.length > 0
        ? options.musicTrackId
        : undefined,
    duckingEnabled:
      typeof options.duckingEnabled === 'boolean' ? options.duckingEnabled : undefined,
    duckLevel:
      typeof options.duckLevel === 'number' && Number.isFinite(options.duckLevel)
        ? Math.max(0.05, Math.min(0.9, options.duckLevel))
        : undefined,
    sfxCues:
      Array.isArray(options.sfxCues) && options.sfxCues.length > 0
        ? options.sfxCues.map((c) => ({ sfxId: c.sfxId, triggerSec: c.triggerSec }))
        : undefined,
    sfxVolume:
      typeof options.sfxVolume === 'number' && Number.isFinite(options.sfxVolume)
        ? Math.max(0, Math.min(1.5, options.sfxVolume))
        : undefined,
    hasBackgroundMedia,
    backgroundMediaType: hasBackgroundMedia ? bgMediaType : undefined,
    captionStyle: options.captionStyle
      ? {
          fontFamily: options.captionStyle.fontFamily,
          fontSize: options.captionStyle.fontSize,
          placement: options.captionStyle.placement,
          textColor: options.captionStyle.textColor,
          accentColor: options.captionStyle.accentColor,
          preset: options.captionStyle.preset,
          alignment: options.captionStyle.alignment,
          verticalOffset: options.captionStyle.verticalOffset,
          horizontalOffset: options.captionStyle.horizontalOffset,
          maxWidthPct: options.captionStyle.maxWidthPct,
          brandWatermark: options.captionStyle.brandWatermark || '',
          gradientEnabled: options.captionStyle.gradientEnabled,
          gradientColor: options.captionStyle.gradientColor,
          gradientPosition: options.captionStyle.gradientPosition,
          gradientStyle: options.captionStyle.gradientStyle,
          gradientHeight: options.captionStyle.gradientHeight,
          gradientWidth: options.captionStyle.gradientWidth,
          gradientOpacity: options.captionStyle.gradientOpacity,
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
}

async function uploadBlobInChunks(
  uploadId: string,
  field: 'source' | 'voice' | 'background' | 'customSfx' | 'customMusic',
  blob: Blob,
  onProgress?: (uploadedBytes: number, totalBytes: number) => void
): Promise<void> {
  let offset = 0;
  while (offset < blob.size) {
    const end = Math.min(blob.size, offset + UPLOAD_CHUNK_BYTES);
    const slice = blob.slice(offset, end);
    const chunkRes = await fetch(
      `/api/video/upload-chunk?uploadId=${encodeURIComponent(uploadId)}&field=${field}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: slice,
      }
    );
    if (!chunkRes.ok) {
      let errMsg = `Upload failed (${chunkRes.status})`;
      try {
        const errJson = (await chunkRes.json()) as { error?: string };
        if (errJson?.error) errMsg = errJson.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(errMsg);
    }
    offset = end;
    onProgress?.(offset, blob.size);
  }
}

async function uploadReelSession(
  options: ServerRenderOptions,
  fmt: ExportVideoFormat
): Promise<{ uploadId: string; meta: ReturnType<typeof buildReelMetaObject> }> {
  const initRes = await fetch('/api/video/upload-init', { method: 'POST' });
  if (!initRes.ok) {
    throw new Error(`Could not start video upload (${initRes.status}).`);
  }
  const initData = (await initRes.json()) as { uploadId?: string };
  if (!initData?.uploadId) {
    throw new Error('Server did not return an upload session ID.');
  }
  const uploadId = initData.uploadId;

  const hasBg = Boolean(
    options.backgroundBlob &&
      options.backgroundBlob.size > 0 &&
      options.backgroundBlob.size <= MAX_BG_BYTES
  );
  const bgMediaType: 'image' | 'video' =
    options.backgroundMediaType === 'image' || options.backgroundMediaType === 'video'
      ? options.backgroundMediaType
      : options.backgroundBlob?.type?.startsWith('image/')
        ? 'image'
        : 'video';

  const totalMb = (options.sourceBlob.size / (1024 * 1024)).toFixed(0);
  options.onProgress?.(`Uploading source video (0/${totalMb} MB)...`);
  await uploadBlobInChunks(uploadId, 'source', options.sourceBlob, (uploaded, total) => {
    const pct = Math.min(100, Math.round((uploaded / Math.max(1, total)) * 100));
    const doneMb = (uploaded / (1024 * 1024)).toFixed(0);
    options.onProgress?.(`Uploading source video ${pct}% (${doneMb}/${totalMb} MB)...`);
  });
  if (options.voiceBlob && options.voiceBlob.size > 0 && options.voiceBlob.size <= MAX_VOICE_BYTES) {
    options.onProgress?.('Uploading voiceover track...');
    await uploadBlobInChunks(uploadId, 'voice', options.voiceBlob);
  }
  if (hasBg && options.backgroundBlob) {
    options.onProgress?.('Uploading background media...');
    await uploadBlobInChunks(uploadId, 'background', options.backgroundBlob);
  }
  if (options.customSfxBlob && options.customSfxBlob.size > 0 && options.customSfxBlob.size <= MAX_VOICE_BYTES) {
    options.onProgress?.('Uploading sound effects...');
    await uploadBlobInChunks(uploadId, 'customSfx', options.customSfxBlob);
  }
  if (options.customMusicBlob && options.customMusicBlob.size > 0 && options.customMusicBlob.size <= MAX_VOICE_BYTES) {
    options.onProgress?.('Uploading background music...');
    await uploadBlobInChunks(uploadId, 'customMusic', options.customMusicBlob);
  }
  options.onProgress?.(`Rendering ${fmt.toUpperCase()} on server...`);

  return {
    uploadId,
    meta: buildReelMetaObject(options, fmt, hasBg, bgMediaType),
  };
}

async function buildReelPayload(
  options: ServerRenderOptions,
  fmt: ExportVideoFormat
): Promise<Uint8Array<ArrayBuffer>> {
  const bgBytes =
    options.backgroundBlob &&
    options.backgroundBlob.size > 0 &&
    options.backgroundBlob.size <= MAX_BG_BYTES
      ? new Uint8Array(await options.backgroundBlob.arrayBuffer())
      : new Uint8Array(0);
  const bgMediaType =
    options.backgroundMediaType === 'image' || options.backgroundMediaType === 'video'
      ? options.backgroundMediaType
      : options.backgroundBlob?.type?.startsWith('image/')
        ? 'image'
        : 'video';

  const metaPayload = buildReelMetaObject(options, fmt, bgBytes.byteLength > 0, bgMediaType);

  const metaBytes = new TextEncoder().encode(JSON.stringify(metaPayload));
  const voiceBytes =
    options.voiceBlob && options.voiceBlob.size > 0 && options.voiceBlob.size <= MAX_VOICE_BYTES
      ? new Uint8Array(await options.voiceBlob.arrayBuffer())
      : new Uint8Array(0);
  const sourceBytes = new Uint8Array(await options.sourceBlob.arrayBuffer());

  const bgSectionSize = bgBytes.byteLength > 0 ? 4 + bgBytes.byteLength : 0;
  const totalSize =
    4 + metaBytes.byteLength + 4 + voiceBytes.byteLength + 4 + sourceBytes.byteLength + bgSectionSize;
  const payload = new Uint8Array(totalSize);
  const view = new DataView(payload.buffer);

  view.setUint32(0, metaBytes.byteLength, false);
  payload.set(metaBytes, 4);

  const voiceLenOffset = 4 + metaBytes.byteLength;
  view.setUint32(voiceLenOffset, voiceBytes.byteLength, false);
  if (voiceBytes.byteLength > 0) {
    payload.set(voiceBytes, voiceLenOffset + 4);
  }

  const sourceLenOffset = voiceLenOffset + 4 + voiceBytes.byteLength;
  if (bgBytes.byteLength > 0) {
    view.setUint32(sourceLenOffset, sourceBytes.byteLength, false);
    payload.set(sourceBytes, sourceLenOffset + 4);
    const bgLenOffset = sourceLenOffset + 4 + sourceBytes.byteLength;
    view.setUint32(bgLenOffset, bgBytes.byteLength, false);
    payload.set(bgBytes, bgLenOffset + 4);
  } else {
    // Backwards-compatible layout (no extra sourceLen header when no background media is sent)
    const compact = new Uint8Array(
      4 + metaBytes.byteLength + 4 + voiceBytes.byteLength + sourceBytes.byteLength
    );
    const cView = new DataView(compact.buffer);
    cView.setUint32(0, metaBytes.byteLength, false);
    compact.set(metaBytes, 4);
    cView.setUint32(voiceLenOffset, voiceBytes.byteLength, false);
    if (voiceBytes.byteLength > 0) {
      compact.set(voiceBytes, voiceLenOffset + 4);
    }
    compact.set(sourceBytes, voiceLenOffset + 4 + voiceBytes.byteLength);
    return compact;
  }
  return payload;
}

/**
 * Packs metadata JSON, optional caption voiceover bytes, and source video bytes
 * into a single binary payload for POST /api/video/render (ffmpeg multi-format export).
 */
export async function renderReelViaServer(options: ServerRenderOptions): Promise<ServerRenderResult> {
  if (!options.sourceBlob || options.sourceBlob.size === 0) {
    throw new Error('Source video file is empty.');
  }
  if (options.sourceBlob.size > MAX_SOURCE_BYTES) {
    throw new Error('Source video exceeds the 500 MB server render limit.');
  }

  const fmt = normalizeExportFormat(options.format);
  const fmtMeta = getExportFormatMeta(fmt);
  const estimatedBytes =
    options.sourceBlob.size +
    (options.voiceBlob?.size || 0) +
    (options.backgroundBlob?.size || 0) +
    (options.customSfxBlob?.size || 0) +
    (options.customMusicBlob?.size || 0);

  let res: Response;
  if (
    estimatedBytes > DIRECT_UPLOAD_LIMIT_BYTES ||
    Boolean(options.customSfxBlob?.size) ||
    Boolean(options.customMusicBlob?.size)
  ) {
    const { uploadId, meta } = await uploadReelSession(options, fmt);
    res = await fetch(`/api/video/render-session?format=${fmt}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId, meta }),
    });
  } else {
    const payload = await buildReelPayload(options, fmt);
    res = await fetch(`/api/video/render?format=${fmt}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: payload,
    });
  }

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

  const rawVideo = await res.blob();
  if (rawVideo.size === 0) {
    throw new Error(`Rendered ${fmtMeta.label} was empty.`);
  }

  const parsedDur = Number(res.headers.get('X-Render-Duration'));
  const parsedW = Number(res.headers.get('X-Render-Width'));
  const parsedH = Number(res.headers.get('X-Render-Height'));
  const hasAudio = res.headers.get('X-Render-Has-Audio') === 'true';

  return {
    blob: new Blob([rawVideo], { type: fmtMeta.mimeType }),
    mimeType: fmtMeta.mimeType,
    width: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : options.width,
    height: Number.isFinite(parsedH) && parsedH > 0 ? parsedH : options.height,
    durationSec:
      Number.isFinite(parsedDur) && parsedDur > 0
        ? Math.max(1, Math.round(parsedDur))
        : Math.max(1, Math.round(options.durationSec)),
    hasAudio,
  };
}

/**
 * Renders an uploaded/attached reel directly on the server and stages it for HTTP attachment download.
 */
export async function stageReelViaServer(
  options: ServerRenderOptions,
  filename: string
): Promise<StagedCardRenderResult> {
  if (!options.sourceBlob || options.sourceBlob.size === 0) {
    throw new Error('Source video file is empty.');
  }
  if (options.sourceBlob.size > MAX_SOURCE_BYTES) {
    throw new Error('Source video exceeds the 500 MB server render limit.');
  }

  const fmt = normalizeExportFormat(options.format);
  const safeFilename = filename.replace(/\.(mp4|webm|mov|mkv|avi)$/i, '') + `.${fmt}`;
  const params = new URLSearchParams({ stage: '1', filename: safeFilename, format: fmt });
  const estimatedBytes =
    options.sourceBlob.size +
    (options.voiceBlob?.size || 0) +
    (options.backgroundBlob?.size || 0) +
    (options.customSfxBlob?.size || 0) +
    (options.customMusicBlob?.size || 0);

  let res: Response;
  if (
    estimatedBytes > DIRECT_UPLOAD_LIMIT_BYTES ||
    Boolean(options.customSfxBlob?.size) ||
    Boolean(options.customMusicBlob?.size)
  ) {
    const { uploadId, meta } = await uploadReelSession(options, fmt);
    res = await fetch(`/api/video/render-session?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId, meta }),
    });
  } else {
    const payload = await buildReelPayload(options, fmt);
    res = await fetch(`/api/video/render?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: payload,
    });
  }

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

  const data = (await res.json()) as StagedCardRenderResult;
  if (!data?.downloadUrl || !data?.token) {
    throw new Error('Server did not return a download link.');
  }
  return data;
}

export interface ServerCardRenderOptions {
  thumbnailUrl?: string;
  voiceBlob?: Blob | null;
  overlayNoDuck?: boolean;
  voiceVolume?: number;
  musicVolume?: number;
  musicTrackId?: string;
  duckingEnabled?: boolean;
  duckLevel?: number;
  customMusicBlob?: Blob | null;
  sfxCues?: Array<{ sfxId: string; triggerSec: number }>;
  sfxVolume?: number;
  width: number;
  height: number;
  durationSec: number;
  focalX: number;
  focalY: number;
  videoScale?: number;
  fitMode: VideoFitMode;
  burnCaptions: boolean;
  format?: ExportVideoFormat;
  captionStyle?: Partial<CaptionStyle> &
    Pick<
      CaptionStyle,
      'fontSize' | 'textColor' | 'accentColor' | 'preset' | 'alignment' | 'verticalOffset' | 'brandWatermark'
    >;
  captions?: CaptionSegment[];
}

async function buildCardPayload(
  options: ServerCardRenderOptions,
  fmt: ExportVideoFormat
): Promise<Uint8Array<ArrayBuffer>> {
  const metaPayload = {
    thumbnailUrl: options.thumbnailUrl || '',
    width: options.width,
    height: options.height,
    durationSec: Math.max(3, Math.min(120, options.durationSec || 30)),
    focalX: Math.max(0, Math.min(100, options.focalX ?? 50)),
    focalY: Math.max(0, Math.min(100, options.focalY ?? 45)),
    videoScale: Math.max(50, Math.min(300, options.videoScale ?? 100)),
    fitMode: options.fitMode || 'contain_blur',
    burnCaptions: Boolean(options.burnCaptions),
    overlayNoDuck: Boolean(options.overlayNoDuck),
    voiceVolume:
      typeof options.voiceVolume === 'number' && Number.isFinite(options.voiceVolume)
        ? Math.max(0, Math.min(1.5, options.voiceVolume))
        : undefined,
    musicVolume:
      typeof options.musicVolume === 'number' && Number.isFinite(options.musicVolume)
        ? Math.max(0, Math.min(1.5, options.musicVolume))
        : undefined,
    musicTrackId:
      typeof options.musicTrackId === 'string' && options.musicTrackId.length > 0
        ? options.musicTrackId
        : undefined,
    duckingEnabled:
      typeof options.duckingEnabled === 'boolean' ? options.duckingEnabled : undefined,
    duckLevel:
      typeof options.duckLevel === 'number' && Number.isFinite(options.duckLevel)
        ? Math.max(0.05, Math.min(0.9, options.duckLevel))
        : undefined,
    sfxCues:
      Array.isArray(options.sfxCues) && options.sfxCues.length > 0
        ? options.sfxCues.map((c) => ({ sfxId: c.sfxId, triggerSec: c.triggerSec }))
        : undefined,
    sfxVolume:
      typeof options.sfxVolume === 'number' && Number.isFinite(options.sfxVolume)
        ? Math.max(0, Math.min(1.5, options.sfxVolume))
        : undefined,
    format: fmt,
    captionStyle: options.captionStyle
      ? {
          fontFamily: options.captionStyle.fontFamily,
          fontSize: options.captionStyle.fontSize,
          placement: options.captionStyle.placement,
          textColor: options.captionStyle.textColor,
          accentColor: options.captionStyle.accentColor,
          preset: options.captionStyle.preset,
          alignment: options.captionStyle.alignment,
          verticalOffset: options.captionStyle.verticalOffset,
          horizontalOffset: options.captionStyle.horizontalOffset,
          maxWidthPct: options.captionStyle.maxWidthPct,
          brandWatermark: options.captionStyle.brandWatermark || '',
          gradientEnabled: options.captionStyle.gradientEnabled,
          gradientColor: options.captionStyle.gradientColor,
          gradientPosition: options.captionStyle.gradientPosition,
          gradientStyle: options.captionStyle.gradientStyle,
          gradientHeight: options.captionStyle.gradientHeight,
          gradientWidth: options.captionStyle.gradientWidth,
          gradientOpacity: options.captionStyle.gradientOpacity,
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
  const customMusicBytes =
    options.customMusicBlob &&
    options.customMusicBlob.size > 0 &&
    options.customMusicBlob.size <= MAX_VOICE_BYTES
      ? new Uint8Array(await options.customMusicBlob.arrayBuffer())
      : new Uint8Array(0);

  const customMusicSectionSize = customMusicBytes.byteLength > 0 ? 4 + customMusicBytes.byteLength : 0;
  const totalSize = 4 + metaBytes.byteLength + 4 + voiceBytes.byteLength + customMusicSectionSize;
  const payload = new Uint8Array(totalSize);
  const view = new DataView(payload.buffer);
  view.setUint32(0, metaBytes.byteLength, false);
  payload.set(metaBytes, 4);

  const voiceLenOffset = 4 + metaBytes.byteLength;
  view.setUint32(voiceLenOffset, voiceBytes.byteLength, false);
  if (voiceBytes.byteLength > 0) {
    payload.set(voiceBytes, voiceLenOffset + 4);
  }
  if (customMusicBytes.byteLength > 0) {
    const musicLenOffset = voiceLenOffset + 4 + voiceBytes.byteLength;
    view.setUint32(musicLenOffset, customMusicBytes.byteLength, false);
    payload.set(customMusicBytes, musicLenOffset + 4);
  }
  return payload;
}

/**
 * Fast exact server-side multi-format renderer for YouTube/sample reels without an attached local video file.
 * Produces smooth zoompan motion, full duration, uncropped framing (contain_blur by default), optional captions,
 * and clearly audible stereo ambient music (+ optional caption voiceover).
 */
export async function renderCardViaServer(options: ServerCardRenderOptions): Promise<ServerRenderResult> {
  const fmt = normalizeExportFormat(options.format);
  const fmtMeta = getExportFormatMeta(fmt);
  const payload = await buildCardPayload(options, fmt);

  const res = await fetch(`/api/video/render-card?format=${fmt}`, {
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

  const rawVideo = await res.blob();
  if (rawVideo.size === 0) {
    throw new Error(`Rendered ${fmtMeta.label} was empty.`);
  }

  const parsedDur = Number(res.headers.get('X-Render-Duration'));
  const parsedW = Number(res.headers.get('X-Render-Width'));
  const parsedH = Number(res.headers.get('X-Render-Height'));
  const hasAudio = res.headers.get('X-Render-Has-Audio') === 'true';

  return {
    blob: new Blob([rawVideo], { type: fmtMeta.mimeType }),
    mimeType: fmtMeta.mimeType,
    width: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : options.width,
    height: Number.isFinite(parsedH) && parsedH > 0 ? parsedH : options.height,
    durationSec:
      Number.isFinite(parsedDur) && parsedDur > 0
        ? Math.max(1, Math.round(parsedDur))
        : Math.max(1, Math.round(options.durationSec)),
    hasAudio,
  };
}

export interface StagedCardRenderResult {
  token: string;
  downloadUrl: string;
  filename: string;
  contentType: string;
  size: number;
  expiresAt: number;
  durationSec: number;
  hasAudio: boolean;
}

/**
 * Renders a YouTube/sample reel video on the server and stages it immediately for HTTP attachment download
 * (zero browser re-upload, avoids iframe blob download blocks and proxy body size limits).
 */
export async function stageCardRenderViaServer(
  options: ServerCardRenderOptions,
  filename: string
): Promise<StagedCardRenderResult> {
  const fmt = normalizeExportFormat(options.format);
  const payload = await buildCardPayload(options, fmt);
  const safeFilename = filename.replace(/\.(mp4|webm|mov|mkv|avi)$/i, '') + `.${fmt}`;
  const params = new URLSearchParams({ stage: '1', filename: safeFilename, format: fmt });

  const res = await fetch(`/api/video/render-card?${params.toString()}`, {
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

  const data = (await res.json()) as StagedCardRenderResult;
  if (!data?.downloadUrl || !data?.token) {
    throw new Error('Server did not return a download link.');
  }
  return data;
}
