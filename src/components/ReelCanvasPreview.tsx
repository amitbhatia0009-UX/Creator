import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkCheck, Captions, CaptionsOff, Download, ImagePlus, Loader2, Mic, MicOff, Move, Music2, Pause, Play, Save, Trash2, Volume1, Volume2, VolumeX } from 'lucide-react';
import {
  ASPECT_RATIO_OPTIONS,
  AUDIO_PRESET_OPTIONS,
  type CaptionSegment,
  type CaptionStyle,
  type ReelRecord,
} from '../types';
import { formatTimecode } from '../lib/validation';
import { getExistingAudioChain, getOrCreateAudioChain } from '../lib/audioMaster';
import { isReelCaptionsVisible, setReelCaptionsVisible } from '../lib/captionPrefs';
import {
  buildAutoSfxCues,
  isCustomSfxId,
  playSfxPreview,
  readReelSfxPrefs,
  type ReelSfxPrefs,
} from '../lib/audioSfx';
import {
  buildCustomSfxMixWav,
  playCustomSfxBlob,
  readReelMixerPrefs,
  type ReelMixerPrefs,
} from '../lib/customSfxStore';
import type { BrollClip } from '../lib/brollStore';
import type { TimelineAudioClip, TimelineVideoClip } from '../lib/timelineClipsStore';
import { getVideoExtension, type SavedVideoRecord } from '../lib/savedVideosStore';
import {
  getExportFormatMeta,
  renderCardViaServer,
  renderReelViaServer,
  stageCardRenderViaServer,
  stageReelViaServer,
  type ExportVideoFormat,
} from '../lib/videoRender';
import { registerStagedDownload, stageAndDownloadBlob, type ReadyDownloadItem } from '../lib/download';
import {
  DownloadFormatModal,
  resolveExportDimensions,
  type ExportQuality,
} from './DownloadFormatModal';

// Module-level cache so generated voiceover WAV URLs stay instant across reel switches & replays
const narrationCache = new Map<string, string>();

const VOICE_PREF_VIDEO_KEY = 'cadence_caption_voice_for_videos';
const VOICE_PREF_SAMPLE_KEY = 'cadence_caption_voice_for_samples';

function extractYouTubeIdFromThumbnail(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const match = url.match(/^https:\/\/(?:i\.ytimg\.com|img\.youtube\.com)\/vi\/([a-zA-Z0-9_-]{11})\//);
  return match ? match[1] : null;
}

function readVoicePref(hasSourceAudio: boolean): boolean {
  try {
    const key = hasSourceAudio ? VOICE_PREF_VIDEO_KEY : VOICE_PREF_SAMPLE_KEY;
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  // Default: use real video/YouTube music & sound (caption voice OFF) when source audio exists
  return !hasSourceAudio;
}

function writeVoicePref(hasSourceAudio: boolean, enabled: boolean): void {
  try {
    const key = hasSourceAudio ? VOICE_PREF_VIDEO_KEY : VOICE_PREF_SAMPLE_KEY;
    window.localStorage.setItem(key, String(enabled));
  } catch {
    // ignore storage errors
  }
}

function buildNarrationScript(reel: ReelRecord): string {
  const captionLines = reel.captions
    .map((c) => c.text.trim())
    .filter((t) => t && t !== '...');
  if (captionLines.length > 0) {
    return captionLines.join(' ').slice(0, 2000);
  }
  return [reel.hook, reel.title].filter(Boolean).join('. ').slice(0, 1000);
}

function base64ToWavUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

interface ReelCanvasPreviewProps {
  reel: ReelRecord;
  compact?: boolean;
  showSafeZones?: boolean;
  variant?: 'light' | 'dark';
  onTimeUpdate?: (sec: number) => void;
  externalSeekSec?: number | null;
  externalPlayToggleSeq?: number;
  enableExport?: boolean;
  showCaptions?: boolean;
  onToggleCaptions?: (next: boolean) => void;
  onReposition?: (focalX: number, focalY: number) => void;
  onResize?: (videoScale: number) => void;
  ownerId?: string;
  onSaveVideo?: (record: SavedVideoRecord, blob: Blob) => Promise<void> | void;
  onOpenSavedVideos?: () => void;
  onAttachSourceVideo?: (reelId: string, file: File) => Promise<void> | void;
  onAttachVisualMedia?: (reelId: string, file: File) => Promise<void> | void;
  onRemoveVisualMedia?: (reelId: string) => Promise<void> | void;
  sfxPrefs?: ReelSfxPrefs;
  mixerPrefs?: ReelMixerPrefs;
  customSfxBlobs?: Record<string, Blob>;
  brollClips?: BrollClip[];
  timelineVideoClips?: TimelineVideoClip[];
  timelineAudioClips?: TimelineAudioClip[];
  mainReelOffsetSec?: number;
  showV1?: boolean;
  showV2?: boolean;
  showA1?: boolean;
  canvasBackgroundColor?: string;
  customCssAspectRatio?: string | null;
  onPlayStateChange?: (playing: boolean) => void;
  onCaptionTransform?: (patch: {
    horizontalOffset?: number;
    verticalOffset?: number;
    alignment?: CaptionStyle['alignment'];
  }) => void;
  onSelectActiveCaption?: (captionIdx: number) => void;
}

export function ReelCanvasPreview({
  reel,
  compact = false,
  showSafeZones = false,
  variant = 'light',
  onTimeUpdate,
  externalSeekSec,
  externalPlayToggleSeq,
  enableExport = false,
  showCaptions,
  onToggleCaptions,
  onReposition,
  onResize,
  ownerId = 'preview',
  onSaveVideo,
  onOpenSavedVideos,
  onAttachSourceVideo,
  onAttachVisualMedia,
  onRemoveVisualMedia,
  sfxPrefs,
  mixerPrefs,
  customSfxBlobs,
  brollClips = [],
  timelineVideoClips = [],
  timelineAudioClips = [],
  mainReelOffsetSec = 0,
  showV1 = true,
  showV2 = true,
  showA1 = true,
  canvasBackgroundColor,
  customCssAspectRatio = null,
  onPlayStateChange,
  onCaptionTransform,
  onSelectActiveCaption,
}: ReelCanvasPreviewProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isSavingVideo, setIsSavingVideo] = useState(false);
  const [isAttachingVideo, setIsAttachingVideo] = useState(false);
  const [isAttachingVisual, setIsAttachingVisual] = useState(false);
  const [justSavedVideo, setJustSavedVideo] = useState(false);
  const attachVideoInputRef = useRef<HTMLInputElement | null>(null);
  const attachVisualInputRef = useRef<HTMLInputElement | null>(null);
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [readyExport, setReadyExport] = useState<ReadyDownloadItem | null>(null);
  const [generatedVoiceUrl, setGeneratedVoiceUrl] = useState('');
  const [isLoadingVoice, setIsLoadingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const dubAudioRef = useRef<HTMLAudioElement | null>(null);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const duration = useMemo(() => {
    const baseDur = Math.max(5, reel.durationSec || 30);
    const mainEnd = Math.max(0, mainReelOffsetSec) + baseDur;
    const vEnd = timelineVideoClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    const aEnd = timelineAudioClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    const bEnd = brollClips.reduce((m, c) => Math.max(m, c.endSec || 0), 0);
    return Math.max(mainEnd, vEnd, aEnd, bEnd);
  }, [reel.durationSec, mainReelOffsetSec, timelineVideoClips, timelineAudioClips, brollClips]);
  const isAudioSource = Boolean(reel.sourceIsAudio && reel.localVideoUrl);
  const hasCustomVisual = Boolean(reel.visualMediaUrl && reel.visualMediaType);
  const timelineVideoRef = useRef<HTMLVideoElement | null>(null);
  const timelineAudioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const effectiveSfxPrefs = useMemo(
    () => sfxPrefs ?? readReelSfxPrefs(reel.id),
    [sfxPrefs, reel.id]
  );
  const effectiveMixerPrefs = useMemo(
    () => mixerPrefs ?? readReelMixerPrefs(reel.id),
    [mixerPrefs, reel.id]
  );
  const sfxCues = useMemo(
    () => buildAutoSfxCues(reel.captions, duration, effectiveSfxPrefs),
    [reel.captions, duration, effectiveSfxPrefs]
  );
  const firedSfxIdsRef = useRef<Set<string>>(new Set());
  const lastSfxTimeRef = useRef<number>(0);

  const youtubeVideoId = useMemo(
    () => (!reel.localVideoUrl ? extractYouTubeIdFromThumbnail(reel.thumbnailUrl) : null),
    [reel.localVideoUrl, reel.thumbnailUrl]
  );
  const hasUploadedVideo = Boolean(reel.localVideoUrl);
  const hasYouTubeVideo = !hasUploadedVideo && Boolean(youtubeVideoId);
  const hasSourceAudio = hasUploadedVideo || hasYouTubeVideo;

  const [captionVoiceEnabled, setCaptionVoiceEnabled] = useState<boolean>(() =>
    Boolean(reel.dubbedAudioUrl) || readVoicePref(hasSourceAudio)
  );
  const [internalShowCaptions, setInternalShowCaptions] = useState<boolean>(() =>
    isReelCaptionsVisible(reel.id)
  );
  const [ytReady, setYtReady] = useState(false);
  const [dragFocal, setDragFocal] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingFrame, setIsDraggingFrame] = useState(false);
  const [dragScale, setDragScale] = useState<number | null>(null);
  const [isResizingFrame, setIsResizingFrame] = useState(false);
  const [isCaptionSelected, setIsCaptionSelected] = useState(false);
  const [dragCaptionPos, setDragCaptionPos] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
    moved: boolean;
    lastX: number;
    lastY: number;
  } | null>(null);
  const captionDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const resizeRef = useRef<{
    pointerId: number;
    centerX: number;
    centerY: number;
    startDist: number;
    baseScale: number;
    lastScale: number;
  } | null>(null);

  const captionsVisible = showCaptions ?? internalShowCaptions;

  const handleToggleCaptions = () => {
    const next = !captionsVisible;
    setReelCaptionsVisible(reel.id, next);
    if (showCaptions === undefined) {
      setInternalShowCaptions(next);
    }
    onToggleCaptions?.(next);
  };

  const style: CaptionStyle = reel.captionStyle;
  const aspectMeta =
    ASPECT_RATIO_OPTIONS.find((a) => a.id === (style.aspectRatio || '9:16')) ??
    ASPECT_RATIO_OPTIONS[0];
  const animation = style.animation || 'pop';
  const fitMode = style.fitMode || 'contain_blur';
  const focalX = style.focalX ?? 50;
  const focalY = style.focalY ?? 45;
  const videoScale = Math.max(50, Math.min(300, style.videoScale ?? 100));
  const effectiveScale = dragScale ?? videoScale;
  const scaleFactor = effectiveScale / 100;
  const effectiveFocalX = dragFocal ? dragFocal.x : focalX;
  const effectiveFocalY = dragFocal ? dragFocal.y : focalY;
  const audioPreset = style.audioPreset || 'studio_voice';
  const canDragFrame = !compact && Boolean(onReposition);
  const canResizeFrame = !compact && Boolean(onResize);
  const canDragCaption = !compact && Boolean(onCaptionTransform);
  const captionX = style.horizontalOffset ?? 50;
  const captionY = style.verticalOffset ?? 76;
  const effectiveCaptionX = dragCaptionPos ? dragCaptionPos.x : captionX;
  const effectiveCaptionY = dragCaptionPos ? dragCaptionPos.y : captionY;
  const captionMaxWidthPct = Math.max(
    28,
    Math.min(94, style.maxWidthPct ?? (aspectMeta.id === '16:9' ? 80 : 88))
  );

  const narrationScript = useMemo(() => buildNarrationScript(reel), [reel]);
  const cacheKey = `${reel.id}:${narrationScript}`;
  const cachedOrDubbedVoice = reel.dubbedAudioUrl || generatedVoiceUrl || narrationCache.get(cacheKey) || '';
  const effectiveVoiceUrl = captionVoiceEnabled ? cachedOrDubbedVoice : '';

  const sendYouTubeCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube.com'
    );
  }, []);

  const youtubeEmbedSrc = useMemo(() => {
    if (!youtubeVideoId) return '';
    const startSec = Math.max(0, Math.floor(reel.startSec || 0));
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams({
      enablejsapi: '1',
      playsinline: '1',
      controls: '0',
      modestbranding: '1',
      rel: '0',
      iv_load_policy: '3',
      start: String(startSec),
    });
    if (origin) params.set('origin', origin);
    return `https://www.youtube.com/embed/${youtubeVideoId}?${params.toString()}`;
  }, [youtubeVideoId, reel.startSec]);

  useEffect(() => {
    setImgFailed(false);
    setCurrentTime(0);
    setIsPlaying(false);
    setVoiceError('');
    setReadyExport(null);
    setExportError('');
    setIsExportModalOpen(false);
    setYtReady(false);
    setDragFocal(null);
    setIsDraggingFrame(false);
    setDragScale(null);
    setIsResizingFrame(false);
    dragRef.current = null;
    resizeRef.current = null;
    setInternalShowCaptions(isReelCaptionsVisible(reel.id));
    setGeneratedVoiceUrl(narrationCache.get(cacheKey) || '');
    setCaptionVoiceEnabled(Boolean(reel.dubbedAudioUrl) || readVoicePref(hasSourceAudio));
    if (videoRef.current && reel.localVideoUrl) {
      videoRef.current.currentTime = reel.startSec || 0;
    }
    if (bgVideoRef.current) {
      bgVideoRef.current.pause();
      bgVideoRef.current.currentTime = 0;
    }
    if (dubAudioRef.current) {
      dubAudioRef.current.pause();
      dubAudioRef.current.currentTime = 0;
    }
  }, [reel.id, reel.thumbnailUrl, reel.localVideoUrl, reel.visualMediaUrl, reel.startSec, reel.dubbedAudioUrl, cacheKey, hasSourceAudio]);

  useEffect(() => {
    setDragFocal(null);
  }, [focalX, focalY]);

  useEffect(() => {
    setDragScale(null);
  }, [videoScale]);

  useEffect(() => {
    setDragCaptionPos(null);
  }, [captionX, captionY]);

  // Listen for official YouTube player time/state updates to keep animated captions tightly synced
  useEffect(() => {
    if (!hasYouTubeVideo) return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube.com' && event.origin !== 'https://www.youtube-nocookie.com') {
        return;
      }
      if (event.source !== ytIframeRef.current?.contentWindow) return;
      let payload: unknown = event.data;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      if (!payload || typeof payload !== 'object') return;
      const msg = payload as {
        event?: string;
        info?: { currentTime?: number; playerState?: number };
      };
      if (msg.event === 'onReady') {
        setYtReady(true);
      }
      if (msg.info && typeof msg.info.currentTime === 'number' && !effectiveVoiceUrl) {
        const rel = msg.info.currentTime - (reel.startSec || 0);
        if (rel >= duration) {
          sendYouTubeCommand('seekTo', [reel.startSec || 0, true]);
          setCurrentTime(0);
        } else if (rel >= 0) {
          setCurrentTime(rel);
        }
      }
      if (msg.info && msg.info.playerState === 0) {
        // Ended -> loop clip cleanly
        sendYouTubeCommand('seekTo', [reel.startSec || 0, true]);
        sendYouTubeCommand('playVideo');
        setCurrentTime(0);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [hasYouTubeVideo, reel.startSec, duration, effectiveVoiceUrl, sendYouTubeCommand]);

  // Keep native video, YouTube embed, & caption voiceover volume/mute synced with Audio mixer sliders
  useEffect(() => {
    const safeVol = Math.max(0, Math.min(1, volume));
    const duckFactor = effectiveVoiceUrl ? 0.28 : 1;
    const sourceVol = Math.max(0, Math.min(1, safeVol * effectiveMixerPrefs.sourceVolume * duckFactor));
    const voiceVol = Math.max(0, Math.min(1, safeVol * effectiveMixerPrefs.voiceVolume));

    if (videoRef.current) {
      videoRef.current.volume = sourceVol;
      videoRef.current.muted = isMuted;
    }
    if (hasYouTubeVideo && ytReady) {
      sendYouTubeCommand('setVolume', [Math.round(sourceVol * 100)]);
      sendYouTubeCommand(isMuted ? 'mute' : 'unMute');
    }
    if (dubAudioRef.current) {
      dubAudioRef.current.volume = voiceVol;
      dubAudioRef.current.muted = isMuted || !captionVoiceEnabled;
    }
  }, [
    volume,
    isMuted,
    effectiveVoiceUrl,
    captionVoiceEnabled,
    hasYouTubeVideo,
    ytReady,
    sendYouTubeCommand,
    reel.localVideoUrl,
    effectiveMixerPrefs.sourceVolume,
    effectiveMixerPrefs.voiceVolume,
  ]);

  // Apply Web Audio mastering preset live to both video and dubbed/narrated audio
  useEffect(() => {
    if (videoRef.current) {
      const existing = getExistingAudioChain(videoRef.current);
      if (existing) {
        existing.applyPreset(audioPreset);
        if (isPlaying) void existing.resume();
      } else if (isPlaying && audioPreset !== 'off') {
        const created = getOrCreateAudioChain(videoRef.current);
        created?.applyPreset(audioPreset);
        void created?.resume();
      }
    }
    if (dubAudioRef.current && effectiveVoiceUrl && (effectiveVoiceUrl.startsWith('data:') || effectiveVoiceUrl.startsWith('blob:'))) {
      const existingDub = getExistingAudioChain(dubAudioRef.current);
      if (existingDub) {
        existingDub.applyPreset(audioPreset);
        if (isPlaying) void existingDub.resume();
      } else if (isPlaying && audioPreset !== 'off') {
        const createdDub = getOrCreateAudioChain(dubAudioRef.current);
        createdDub?.applyPreset(audioPreset);
        void createdDub?.resume();
      }
    }
  }, [audioPreset, isPlaying, effectiveVoiceUrl]);

  // Reset triggered SFX cue markers when switching reels, pausing, or scrubbing
  useEffect(() => {
    if (!isPlaying) {
      firedSfxIdsRef.current.clear();
      lastSfxTimeRef.current = currentTime;
    }
  }, [isPlaying, reel.id]);

  // Live preview playback: fire synced built-in and custom uploaded SFX right on caption highlights
  useEffect(() => {
    if (!isPlaying || isMuted || !effectiveSfxPrefs.enabled || sfxCues.length === 0) {
      lastSfxTimeRef.current = currentTime;
      return;
    }
    if (currentTime < lastSfxTimeRef.current - 0.5) {
      firedSfxIdsRef.current.clear();
    }
    const effectiveVol = Math.max(0, Math.min(1.5, effectiveMixerPrefs.sfxVolume * volume));
    if (effectiveVol <= 0.01) {
      lastSfxTimeRef.current = currentTime;
      return;
    }
    for (const cue of sfxCues) {
      if (cue.muted || firedSfxIdsRef.current.has(cue.id)) continue;
      if (currentTime >= cue.triggerSec && currentTime <= cue.triggerSec + 0.4) {
        firedSfxIdsRef.current.add(cue.id);
        if (isCustomSfxId(cue.sfxId)) {
          const rawId = cue.sfxId.replace(/^custom:/, '');
          const blob = customSfxBlobs?.[rawId];
          if (blob) void playCustomSfxBlob(rawId, blob, { volume: effectiveVol });
        } else {
          playSfxPreview(cue.sfxId, effectiveVol);
        }
      }
    }
    lastSfxTimeRef.current = currentTime;
  }, [
    isPlaying,
    isMuted,
    currentTime,
    sfxCues,
    effectiveSfxPrefs.enabled,
    effectiveMixerPrefs.sfxVolume,
    customSfxBlobs,
    volume,
  ]);

  useEffect(() => {
    if (externalSeekSec === null || externalSeekSec === undefined) return;
    const clamped = Math.max(0, Math.min(duration, externalSeekSec));
    setCurrentTime(clamped);
    firedSfxIdsRef.current.clear();
    lastSfxTimeRef.current = clamped;
    if (videoRef.current && reel.localVideoUrl) {
      videoRef.current.currentTime = (reel.startSec || 0) + clamped;
    }
    if (hasYouTubeVideo && ytReady) {
      sendYouTubeCommand('seekTo', [(reel.startSec || 0) + clamped, true]);
    }
    if (dubAudioRef.current && effectiveVoiceUrl && Number.isFinite(dubAudioRef.current.duration) && dubAudioRef.current.duration > 0) {
      dubAudioRef.current.currentTime = Math.min(
        dubAudioRef.current.duration,
        (clamped / duration) * dubAudioRef.current.duration
      );
    }
  }, [externalSeekSec, duration, reel.localVideoUrl, reel.startSec, hasYouTubeVideo, ytReady, sendYouTubeCommand, effectiveVoiceUrl]);

  const lastPlayToggleSeqRef = useRef<number | undefined>(externalPlayToggleSeq);
  const togglePlayRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    if (externalPlayToggleSeq === undefined) return;
    if (lastPlayToggleSeqRef.current === externalPlayToggleSeq) return;
    lastPlayToggleSeqRef.current = externalPlayToggleSeq;
    void togglePlayRef.current();
  }, [externalPlayToggleSeq]);

  // Smooth playback clock for sample stills when neither real video nor voice drives time
  useEffect(() => {
    if (!isPlaying || hasUploadedVideo || effectiveVoiceUrl || (hasYouTubeVideo && ytReady)) return;
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setCurrentTime((prev) => {
        const next = prev + dt;
        return next >= duration ? 0 : next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, hasUploadedVideo, hasYouTubeVideo, ytReady, effectiveVoiceUrl, duration]);

  useEffect(() => {
    onTimeUpdate?.(currentTime);
  }, [currentTime, onTimeUpdate]);

  useEffect(() => {
    onPlayStateChange?.(isPlaying);
  }, [isPlaying, onPlayStateChange]);

  const activeTimelineClip = useMemo(
    () =>
      timelineVideoClips.find(
        (c) => currentTime >= c.startSec && currentTime < c.startSec + c.durationSec
      ) ?? null,
    [timelineVideoClips, currentTime]
  );

  // Keep active V1 video clip synced with playhead, speed, trim offset & volume
  useEffect(() => {
    const vEl = timelineVideoRef.current;
    if (!vEl || !activeTimelineClip || activeTimelineClip.kind !== 'video' || !activeTimelineClip.url) return;
    const speed = Math.max(0.5, Math.min(2, activeTimelineClip.speed || 1));
    vEl.playbackRate = speed;
    vEl.muted = Boolean(isMuted || activeTimelineClip.muted);
    vEl.volume = Math.max(0, Math.min(1, (activeTimelineClip.volume ?? 1) * volume));
    const expectedTime = (activeTimelineClip.trimInSec || 0) + Math.max(0, currentTime - activeTimelineClip.startSec) * speed;
    if (Math.abs(vEl.currentTime - expectedTime) > 0.35) {
      try {
        vEl.currentTime = expectedTime;
      } catch {
        // ignore until metadata loads
      }
    }
    if (isPlaying) {
      void vEl.play().catch(() => {});
    } else {
      vEl.pause();
    }
  }, [activeTimelineClip, currentTime, isPlaying, isMuted, volume]);

  // Keep A1 timeline audio clips synced with playhead, mute & volume
  useEffect(() => {
    for (const clip of timelineAudioClips) {
      const el = timelineAudioRefs.current.get(clip.id);
      if (!el) continue;
      const inRange = showA1 && currentTime >= clip.startSec && currentTime < clip.startSec + clip.durationSec;
      el.muted = Boolean(!showA1 || isMuted || clip.muted);
      el.volume = Math.max(0, Math.min(1, (clip.volume ?? 0.85) * volume));
      if (!inRange || !isPlaying) {
        if (!el.paused) el.pause();
        continue;
      }
      const expected = (clip.trimInSec || 0) + Math.max(0, currentTime - clip.startSec);
      if (Math.abs(el.currentTime - expected) > 0.4) {
        try {
          el.currentTime = expected;
        } catch {
          // ignore
        }
      }
      if (el.paused) {
        void el.play().catch(() => {});
      }
    }
  }, [timelineAudioClips, currentTime, isPlaying, isMuted, volume, showA1]);

  const ensureVoiceoverUrl = useCallback(async (): Promise<string> => {
    if (reel.dubbedAudioUrl) return reel.dubbedAudioUrl;
    const cached = narrationCache.get(cacheKey);
    if (cached) {
      setGeneratedVoiceUrl(cached);
      return cached;
    }
    if (!narrationScript || narrationScript.length < 3) {
      return '';
    }

    setIsLoadingVoice(true);
    setVoiceError('');
    try {
      const res = await fetch('/api/ai/narrate-reel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: narrationScript,
          voice: 'Kore',
          languageCode: 'en-US',
        }),
      });
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string; error?: string };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Could not generate reel voiceover.');
      }
      const wavUrl = base64ToWavUrl(data.audioBase64, data.mimeType || 'audio/wav');
      narrationCache.set(cacheKey, wavUrl);
      setGeneratedVoiceUrl(wavUrl);
      return wavUrl;
    } catch (error) {
      setVoiceError(error instanceof Error ? error.message : 'Voice unavailable');
      return '';
    } finally {
      setIsLoadingVoice(false);
    }
  }, [reel.dubbedAudioUrl, cacheKey, narrationScript]);

  const activeCaptionIndex = useMemo(() => {
    const idx = reel.captions.findIndex(
      (seg) => currentTime >= seg.startSec && currentTime <= seg.endSec
    );
    return idx >= 0 ? idx : 0;
  }, [reel.captions, currentTime]);

  const activeCaption: CaptionSegment | null = reel.captions[activeCaptionIndex] ?? null;

  const captionProgress = useMemo(() => {
    if (!activeCaption) return 1;
    const segDur = Math.max(0.4, activeCaption.endSec - activeCaption.startSec);
    return Math.max(0, Math.min(1, (currentTime - activeCaption.startSec) / segDur));
  }, [activeCaption, currentTime]);

  const playVoiceAudioElement = (audioEl: HTMLAudioElement, url: string, seekRatio: number) => {
    if (audioEl.src !== url) {
      audioEl.src = url;
      audioEl.load();
    }
    audioEl.volume = Math.max(0, Math.min(1, volume));
    audioEl.muted = isMuted;
    const startAt = () => {
      if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        audioEl.currentTime = Math.min(audioEl.duration * 0.99, Math.max(0, seekRatio * audioEl.duration));
      }
      void audioEl.play().catch((err) => {
        console.warn('Voice playback blocked:', err);
        setVoiceError('Tap play again to start voice');
        setIsPlaying(false);
      });
    };
    if (audioEl.readyState >= 1) {
      startAt();
    } else {
      audioEl.onloadedmetadata = () => {
        audioEl.onloadedmetadata = null;
        startAt();
      };
      void audioEl.play().catch(() => {
        // Wait for loadedmetadata startAt
      });
    }
  };

  const handleToggleCaptionVoice = async () => {
    const next = !captionVoiceEnabled;
    setCaptionVoiceEnabled(next);
    writeVoicePref(hasSourceAudio, next);
    setVoiceError('');

    if (!next) {
      dubAudioRef.current?.pause();
      if (videoRef.current) videoRef.current.volume = Math.max(0, Math.min(1, volume));
      if (hasYouTubeVideo && ytReady) {
        sendYouTubeCommand('setVolume', [Math.round(Math.max(0, Math.min(1, volume)) * 100)]);
      }
      return;
    }

    if (isPlaying) {
      let voiceUrl = cachedOrDubbedVoice;
      if (!voiceUrl && !isLoadingVoice) {
        voiceUrl = await ensureVoiceoverUrl();
      }
      if (voiceUrl && dubAudioRef.current) {
        const ratio = Math.max(0, Math.min(0.99, currentTime / duration));
        playVoiceAudioElement(dubAudioRef.current, voiceUrl, ratio);
      }
    }
  };

  const togglePlay = async () => {
    setVoiceError('');

    // 1. Uploaded video file: always keep original video music & sound playing (duck if caption voice is ON)
    if (hasUploadedVideo && videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
        bgVideoRef.current?.pause();
        dubAudioRef.current?.pause();
        setIsPlaying(false);
      } else {
        if (audioPreset !== 'off') {
          const chain = getOrCreateAudioChain(videoRef.current);
          chain?.applyPreset(audioPreset);
          void chain?.resume();
        } else {
          const existing = getExistingAudioChain(videoRef.current);
          existing?.applyPreset('off');
          void existing?.resume();
        }
        const targetStart = reel.startSec || 0;
        const targetEnd = targetStart + duration;
        if (videoRef.current.currentTime < targetStart || videoRef.current.currentTime >= targetEnd) {
          videoRef.current.currentTime = targetStart;
        }
        const safeVol = Math.max(0, Math.min(1, volume));
        videoRef.current.muted = isMuted;

        if (captionVoiceEnabled) {
          let voiceUrl = cachedOrDubbedVoice;
          if (!voiceUrl && !isLoadingVoice) {
            voiceUrl = await ensureVoiceoverUrl();
          }
          if (voiceUrl && dubAudioRef.current) {
            videoRef.current.volume = safeVol * 0.28;
            const ratio = Math.max(0, Math.min(1, (videoRef.current.currentTime - targetStart) / duration));
            playVoiceAudioElement(dubAudioRef.current, voiceUrl, ratio);
          } else {
            videoRef.current.volume = safeVol;
          }
        } else {
          videoRef.current.volume = safeVol;
          dubAudioRef.current?.pause();
        }

        try {
          await videoRef.current.play();
          if (bgVideoRef.current && reel.visualMediaUrl && reel.visualMediaType === 'video') {
            bgVideoRef.current.currentTime = 0;
            void bgVideoRef.current.play().catch(() => {
              // ignore muted background video autoplay restriction
            });
          }
          setIsPlaying(true);
        } catch (err) {
          console.warn('Video play blocked:', err);
          setVoiceError('Could not start video playback');
          setIsPlaying(false);
        }
      }
      return;
    }

    // 2. YouTube video reel: play official YouTube embed with its real music & sound (duck if caption voice is ON)
    if (hasYouTubeVideo) {
      if (isPlaying) {
        sendYouTubeCommand('pauseVideo');
        dubAudioRef.current?.pause();
        setIsPlaying(false);
        return;
      }

      const safeVol = Math.max(0, Math.min(1, volume));
      const targetSec = (reel.startSec || 0) + (currentTime >= duration - 0.3 ? 0 : currentTime);
      if (currentTime >= duration - 0.3) setCurrentTime(0);

      let voiceUrl = '';
      if (captionVoiceEnabled) {
        voiceUrl = cachedOrDubbedVoice;
        if (!voiceUrl && !isMuted && !isLoadingVoice) {
          voiceUrl = await ensureVoiceoverUrl();
        }
      }

      sendYouTubeCommand('seekTo', [targetSec, true]);
      sendYouTubeCommand('setVolume', [Math.round(safeVol * (voiceUrl ? 0.28 : 1) * 100)]);
      sendYouTubeCommand(isMuted ? 'mute' : 'unMute');
      sendYouTubeCommand('playVideo');

      if (voiceUrl && dubAudioRef.current) {
        const ratio = currentTime >= duration - 0.3 ? 0 : currentTime / duration;
        playVoiceAudioElement(dubAudioRef.current, voiceUrl, ratio);
      } else {
        dubAudioRef.current?.pause();
      }
      setIsPlaying(true);
      return;
    }

    // 3. Static sample / transcript reel without source video
    if (isPlaying) {
      dubAudioRef.current?.pause();
      setIsPlaying(false);
      return;
    }

    if (captionVoiceEnabled) {
      let voiceUrl = cachedOrDubbedVoice;
      if (!voiceUrl && !isMuted && !isLoadingVoice) {
        voiceUrl = await ensureVoiceoverUrl();
      }
      if (voiceUrl && dubAudioRef.current) {
        const ratio = currentTime >= duration - 0.3 ? 0 : currentTime / duration;
        if (ratio === 0) setCurrentTime(0);
        playVoiceAudioElement(dubAudioRef.current, voiceUrl, ratio);
      }
    }
    setIsPlaying(true);
  };
  togglePlayRef.current = togglePlay;

  const handleVideoTimeUpdate = () => {
    if (!videoRef.current) return;
    const rel = videoRef.current.currentTime - (reel.startSec || 0);
    if (rel >= duration) {
      videoRef.current.currentTime = reel.startSec || 0;
      if (bgVideoRef.current) bgVideoRef.current.currentTime = 0;
      if (dubAudioRef.current) dubAudioRef.current.currentTime = 0;
      setCurrentTime(0);
    } else if (rel >= 0) {
      setCurrentTime(rel);
    }
  };

  const handleVoiceTimeUpdate = () => {
    if (hasUploadedVideo || !captionVoiceEnabled || !dubAudioRef.current) return;
    const aDur = dubAudioRef.current.duration;
    if (Number.isFinite(aDur) && aDur > 0) {
      const ratio = Math.max(0, Math.min(1, dubAudioRef.current.currentTime / aDur));
      setCurrentTime(ratio * duration);
    }
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (videoRef.current && reel.localVideoUrl) {
      videoRef.current.currentTime = (reel.startSec || 0) + next;
    }
    if (hasYouTubeVideo) {
      sendYouTubeCommand('seekTo', [(reel.startSec || 0) + next, true]);
    }
    if (dubAudioRef.current && effectiveVoiceUrl && Number.isFinite(dubAudioRef.current.duration) && dubAudioRef.current.duration > 0) {
      dubAudioRef.current.currentTime = Math.min(
        dubAudioRef.current.duration,
        (next / duration) * dubAudioRef.current.duration
      );
    }
  };

  // Render exact HD platform aspect ratio video with real moving video, audio/music & optional burned-in captions
  const renderFinalVideoBlob = async (
    preferredFormat: ExportVideoFormat = 'mp4',
    targetDims?: { width: number; height: number }
  ): Promise<{
    blob: Blob;
    width: number;
    height: number;
    durationSec: number;
    audioAttached: boolean;
    hasMovingVideo: boolean;
    captionsBurned: boolean;
    mimeType: string;
  }> => {
    const shouldBurnCaptions = showCaptions !== undefined ? showCaptions : isReelCaptionsVisible(reel.id);
    const width = targetDims?.width ?? aspectMeta.width;
    const height = targetDims?.height ?? aspectMeta.height;
    setExportStatus(`Preparing ${aspectMeta.id} (${width}×${height})...`);

    // Resolve optional caption voiceover (only when user enabled Caption voice or dubbed)
    let voiceUrlForExport = captionVoiceEnabled ? cachedOrDubbedVoice : '';
    if (captionVoiceEnabled && !voiceUrlForExport) {
      setExportStatus('Generating caption voice...');
      voiceUrlForExport = await ensureVoiceoverUrl();
    }

    // Primary exact path 1: server-side ffmpeg MP4 render for uploaded/attached videos.
    // Guarantees exact full duration, real audio/music (or ambient bed if silent), uncropped framing, and optional captions.
    if (reel.localVideoUrl) {
      setExportStatus(`Rendering MP4 ${aspectMeta.id} · ${formatTimecode(duration)}...`);
      const sourceRes = await fetch(reel.localVideoUrl);
      if (sourceRes.ok) {
        const sourceBlob = await sourceRes.blob();
        let voiceBlob: Blob | null = null;
        if (voiceUrlForExport) {
          try {
            const voiceRes = await fetch(voiceUrlForExport);
            if (voiceRes.ok) voiceBlob = await voiceRes.blob();
          } catch {
            voiceBlob = null;
          }
        }

        if (sourceBlob.size > 0 && sourceBlob.size <= 75 * 1024 * 1024) {
          const activeUnmutedCues = sfxCues.filter((c) => !c.muted);
          const sfxCuePayload = activeUnmutedCues
            .filter((c) => !isCustomSfxId(c.sfxId))
            .map((c) => ({ sfxId: c.sfxId, triggerSec: c.triggerSec }));
          const customSfxBlob =
            customSfxBlobs && activeUnmutedCues.some((c) => isCustomSfxId(c.sfxId))
              ? await buildCustomSfxMixWav({
                  cues: activeUnmutedCues,
                  customBlobs: customSfxBlobs,
                  durationSec: duration,
                  sfxVolume: effectiveMixerPrefs.sfxVolume,
                })
              : null;
          let backgroundBlob: Blob | null = null;
          let backgroundMediaType: 'image' | 'video' | undefined;
          if (reel.visualMediaUrl && reel.visualMediaType) {
            try {
              const bgRes = await fetch(reel.visualMediaUrl);
              if (bgRes.ok) {
                backgroundBlob = await bgRes.blob();
                backgroundMediaType = reel.visualMediaType;
              }
            } catch {
              backgroundBlob = null;
            }
          }
          const serverOut = await renderReelViaServer({
            sourceBlob,
            voiceBlob,
            overlayNoDuck: !voiceBlob && (sfxCuePayload.length > 0 || Boolean(customSfxBlob)),
            sourceVolume: effectiveMixerPrefs.sourceVolume,
            voiceVolume: effectiveMixerPrefs.voiceVolume,
            musicVolume: effectiveMixerPrefs.musicVolume,
            customSfxBlob,
            sfxCues: sfxCuePayload,
            sfxVolume: effectiveMixerPrefs.sfxVolume,
            backgroundBlob,
            backgroundMediaType,
            width,
            height,
            startSec: reel.startSec || 0,
            durationSec: duration,
            focalX,
            focalY,
            videoScale,
            fitMode,
            audioPreset,
            burnCaptions: shouldBurnCaptions,
            format: preferredFormat,
            captionStyle: {
              fontSize: style.fontSize,
              textColor: style.textColor,
              accentColor: style.accentColor,
              preset: style.preset,
              alignment: style.alignment,
              verticalOffset: style.verticalOffset,
              brandWatermark: style.brandWatermark,
            },
            captions: reel.captions,
          });
          return {
            blob: serverOut.blob,
            width: serverOut.width,
            height: serverOut.height,
            durationSec: serverOut.durationSec,
            audioAttached: serverOut.hasAudio,
            hasMovingVideo: true,
            captionsBurned: shouldBurnCaptions,
            mimeType: serverOut.mimeType,
          };
        }
      }
    } else {
      // Primary exact path 2: fast server-side ffmpeg MP4 render for YouTube/sample reels.
      // Never falls back to a fragile real-time MediaRecorder or 4-second silent WebM.
      setExportStatus(`Rendering MP4 ${aspectMeta.id} · ${formatTimecode(duration)}...`);
      let voiceBlob: Blob | null = null;
      if (voiceUrlForExport) {
        try {
          const voiceRes = await fetch(voiceUrlForExport);
          if (voiceRes.ok) voiceBlob = await voiceRes.blob();
        } catch {
          voiceBlob = null;
        }
      }
      const activeCardCues = sfxCues.filter((c) => !c.muted && !isCustomSfxId(c.sfxId));
      const sfxCuePayload = activeCardCues.map((c) => ({ sfxId: c.sfxId, triggerSec: c.triggerSec }));
      const cardOut = await renderCardViaServer({
        thumbnailUrl: reel.thumbnailUrl,
        voiceBlob,
        overlayNoDuck: !voiceBlob && sfxCuePayload.length > 0,
        voiceVolume: effectiveMixerPrefs.voiceVolume,
        musicVolume: effectiveMixerPrefs.musicVolume,
        sfxCues: sfxCuePayload,
        sfxVolume: effectiveMixerPrefs.sfxVolume,
        width,
        height,
        durationSec: duration,
        focalX,
        focalY,
        videoScale,
        fitMode,
        burnCaptions: shouldBurnCaptions,
        format: preferredFormat,
        captionStyle: {
          fontSize: style.fontSize,
          textColor: style.textColor,
          accentColor: style.accentColor,
          preset: style.preset,
          alignment: style.alignment,
          verticalOffset: style.verticalOffset,
          brandWatermark: style.brandWatermark,
        },
        captions: reel.captions,
      });
      return {
        blob: cardOut.blob,
        width: cardOut.width,
        height: cardOut.height,
        durationSec: cardOut.durationSec,
        audioAttached: cardOut.hasAudio,
        hasMovingVideo: true,
        captionsBurned: shouldBurnCaptions,
        mimeType: cardOut.mimeType,
      };
    }

    let exportAudioCtx: AudioContext | null = null;
    let exportSourceNode: AudioBufferSourceNode | null = null;
    let exportVideoEl: HTMLVideoElement | null = null;
    let audioAttached = false;
    let stopLoop = false;
    let rafId = 0;
    let pumpTimer = 0;

    try {
      // Create & resume AudioContext synchronously inside user click gesture so browsers never mute the track
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        exportAudioCtx = new AudioCtx();
        void exportAudioCtx.resume().catch(() => {
          // Will re-check state below
        });
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      // Load static/thumbnail fallback image cleanly (used only if no playable source video is attached)
      let imgEl: HTMLImageElement | null = null;
      if (reel.thumbnailUrl) {
        imgEl = new Image();
        if (/^https?:\/\//i.test(reel.thumbnailUrl)) {
          imgEl.crossOrigin = 'anonymous';
        }
        await new Promise<void>((resolve) => {
          if (!imgEl) return resolve();
          const t = window.setTimeout(resolve, 2500);
          imgEl.onload = () => {
            window.clearTimeout(t);
            resolve();
          };
          imgEl.onerror = () => {
            window.clearTimeout(t);
            resolve();
          };
          imgEl.src = reel.thumbnailUrl;
        });
      }

      const videoStream = canvas.captureStream(30);
      const exportTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      const dest = exportAudioCtx ? exportAudioCtx.createMediaStreamDestination() : null;

      let voiceBufferDuration = 0;
      if (exportAudioCtx && dest && voiceUrlForExport) {
        try {
          if (exportAudioCtx.state === 'suspended') {
            await exportAudioCtx.resume();
          }
          const voiceRes = await fetch(voiceUrlForExport);
          const voiceBuf = await voiceRes.arrayBuffer();
          const decodedVoice = await exportAudioCtx.decodeAudioData(voiceBuf);
          voiceBufferDuration = decodedVoice.duration;
          exportSourceNode = exportAudioCtx.createBufferSource();
          exportSourceNode.buffer = decodedVoice;
          const voiceGain = exportAudioCtx.createGain();
          voiceGain.gain.value = 1;
          exportSourceNode.connect(voiceGain);
          voiceGain.connect(dest);
          const voiceKeepalive = exportAudioCtx.createGain();
          voiceKeepalive.gain.value = 0;
          voiceGain.connect(voiceKeepalive);
          voiceKeepalive.connect(exportAudioCtx.destination);
          audioAttached = true;
        } catch (voiceErr) {
          console.warn('Could not decode caption voice for export:', voiceErr);
        }
      }

      // Attach offscreen <video> invisibly to DOM so browsers decode every frame smoothly during capture
      let exportVideoReady = false;
      let clipMaxDuration = duration;
      let startAt = 0;
      if (reel.localVideoUrl) {
        exportVideoEl = document.createElement('video');
        exportVideoEl.src = reel.localVideoUrl;
        exportVideoEl.playsInline = true;
        exportVideoEl.setAttribute('playsinline', 'true');
        exportVideoEl.preload = 'auto';
        exportVideoEl.muted = false;
        exportVideoEl.volume = 1;
        // Never set crossOrigin on blob:/data: URLs (can break decoding in some browsers)
        if (/^https?:\/\//i.test(reel.localVideoUrl)) {
          exportVideoEl.crossOrigin = 'anonymous';
        }
        exportVideoEl.style.position = 'fixed';
        exportVideoEl.style.left = '-9999px';
        exportVideoEl.style.top = '0';
        exportVideoEl.style.width = '2px';
        exportVideoEl.style.height = '2px';
        exportVideoEl.style.opacity = '0.001';
        exportVideoEl.style.pointerEvents = 'none';
        document.body.appendChild(exportVideoEl);

        await new Promise<void>((resolve) => {
          if (!exportVideoEl) return resolve();
          const timer = window.setTimeout(resolve, 6000);
          const done = () => {
            window.clearTimeout(timer);
            resolve();
          };
          exportVideoEl.addEventListener('loadeddata', done, { once: true });
          exportVideoEl.addEventListener('canplay', done, { once: true });
          exportVideoEl.addEventListener('error', done, { once: true });
          exportVideoEl.load();
        });

        if (exportVideoEl.readyState >= 1) {
          const mediaDur = Number.isFinite(exportVideoEl.duration) ? exportVideoEl.duration : duration;
          startAt = Math.max(0, Math.min(reel.startSec || 0, Math.max(0, mediaDur - 0.5)));
          clipMaxDuration = Math.max(2, Math.min(duration, Math.max(2, mediaDur - startAt)));

          if (Math.abs(exportVideoEl.currentTime - startAt) > 0.15) {
            await new Promise<void>((resolve) => {
              if (!exportVideoEl) return resolve();
              const timer = window.setTimeout(resolve, 2500);
              const done = () => {
                window.clearTimeout(timer);
                resolve();
              };
              exportVideoEl.addEventListener('seeked', done, { once: true });
              exportVideoEl.addEventListener('error', done, { once: true });
              exportVideoEl.currentTime = startAt;
            });
          }

          exportVideoReady =
            exportVideoEl.videoWidth > 0 &&
            exportVideoEl.videoHeight > 0 &&
            exportVideoEl.readyState >= 2;

          // Route live uploaded video audio (music, SFX, real voice) directly into MediaStreamDestination
          if (exportVideoReady && exportAudioCtx && dest) {
            try {
              if (exportAudioCtx.state === 'suspended') {
                await exportAudioCtx.resume();
              }
              const mediaSource = exportAudioCtx.createMediaElementSource(exportVideoEl);
              const cfg =
                AUDIO_PRESET_OPTIONS.find((p) => p.id === audioPreset) ?? AUDIO_PRESET_OPTIONS[0];
              let lastNode: AudioNode = mediaSource;

              if (cfg.id !== 'off') {
                const hp = exportAudioCtx.createBiquadFilter();
                hp.type = 'highpass';
                hp.frequency.value = cfg.highpassHz;
                const warmth = exportAudioCtx.createBiquadFilter();
                warmth.type = 'peaking';
                warmth.frequency.value = 240;
                warmth.Q.value = 1;
                warmth.gain.value = cfg.warmthDb;
                const presence = exportAudioCtx.createBiquadFilter();
                presence.type = 'peaking';
                presence.frequency.value = 3200;
                presence.Q.value = 1.1;
                presence.gain.value = cfg.presenceDb;
                const comp = exportAudioCtx.createDynamicsCompressor();
                comp.threshold.value = cfg.thresholdDb;
                comp.ratio.value = cfg.id === 'noisy_room' ? 6 : 4;
                comp.knee.value = 18;
                comp.attack.value = 0.008;
                comp.release.value = 0.16;
                lastNode.connect(hp);
                hp.connect(warmth);
                warmth.connect(presence);
                presence.connect(comp);
                lastNode = comp;
              }

              const sourceGain = exportAudioCtx.createGain();
              // Duck original video music smoothly when caption voice is layered on top
              sourceGain.gain.value = (exportSourceNode ? 0.28 : 1.0) * (cfg.id === 'off' ? 1 : cfg.gainBoost);
              lastNode.connect(sourceGain);
              sourceGain.connect(dest);
              // Silent keepalive keeps Chrome's Web Audio pull graph ticking reliably during MediaRecorder capture
              const silentKeepalive = exportAudioCtx.createGain();
              silentKeepalive.gain.value = 0;
              sourceGain.connect(silentKeepalive);
              silentKeepalive.connect(exportAudioCtx.destination);
              audioAttached = true;
            } catch (videoAudioErr) {
              console.warn('Could not route live video audio into export:', videoAudioErr);
            }
          }
        }
      }

      if (dest && audioAttached) {
        exportTracks.push(...dest.stream.getAudioTracks());
      }

      const combinedStream = new MediaStream(exportTracks);
      const mimeCandidates = audioAttached
        ? [
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp9,opus',
            'video/webm',
          ]
        : [
            'video/webm;codecs=vp8',
            'video/webm;codecs=vp9',
            'video/webm',
          ];
      const preferredMime =
        mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ||
        'video/webm';

      const recorder = new MediaRecorder(combinedStream, {
        mimeType: preferredMime,
        videoBitsPerSecond: 3_500_000,
        audioBitsPerSecond: audioAttached ? 128_000 : undefined,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      // Match the exact reel duration (never truncate to 4-8 seconds)
      const renderSeconds = exportVideoReady
        ? Math.min(clipMaxDuration, 60)
        : Math.min(Math.max(duration, voiceBufferDuration), 60);

      // Start playback & wait for first advancing frame before recording
      if (exportAudioCtx && exportAudioCtx.state === 'suspended') {
        await exportAudioCtx.resume().catch(() => {
          // ignore
        });
      }
      if (exportVideoEl && exportVideoReady) {
        try {
          await exportVideoEl.play();
        } catch {
          // Retry muted only if browser policy blocked unmuted playback
          exportVideoEl.muted = true;
          await exportVideoEl.play().catch((err) => {
            console.warn('Export video element play warning:', err);
          });
        }
        // Give decoder a brief beat to present the live frame
        await new Promise((r) => window.setTimeout(r, 80));
      }

      // Paint initial frame so frame 0 is guaranteed populated
      const drawMedia = (src: CanvasImageSource, sw: number, sh: number, elapsedSec: number) => {
        if (sw <= 0 || sh <= 0) return false;
        if (fitMode === 'contain_blur') {
          const bgScale = Math.max(width / sw, height / sh);
          ctx.save();
          ctx.filter = 'blur(24px) brightness(0.55)';
          ctx.drawImage(src, (width - sw * bgScale) / 2, (height - sh * bgScale) / 2, sw * bgScale, sh * bgScale);
          ctx.restore();
          const fgScale = Math.min(width / sw, height / sh) * scaleFactor;
          const dw = sw * fgScale;
          const dh = sh * fgScale;
          ctx.drawImage(src, (width - dw) * (focalX / 100), (height - dh) * (focalY / 100), dw, dh);
        } else {
          const scale = Math.max(width / sw, height / sh) * scaleFactor;
          const dw = sw * scale;
          const dh = sh * scale;
          const dx = (width - dw) * (focalX / 100);
          const dy = (height - dh) * (focalY / 100);
          ctx.drawImage(src, dx, dy, dw, dh);
        }
        return true;
      };

      // Match Studio preview font scale proportionally to export canvas width (preview base ~330px)
      const previewBaseW = aspectMeta.id === '16:9' ? 560 : aspectMeta.id === '1:1' ? 360 : 330;
      const baseSizeScale =
        aspectMeta.id === '16:9' ? 0.64 : aspectMeta.id === '1:1' ? 0.78 : aspectMeta.id === '4:5' ? 0.88 : 1;
      const exportFontPx = Math.round(style.fontSize * baseSizeScale * (width / previewBaseW));
      const padX = Math.round(width * 0.08);
      const maxTextW = width - padX * 2;
      let videoFramesDrawn = 0;

      const paintFrame = (elapsedSec: number) => {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, width, height);

        if (exportVideoEl && exportVideoReady && exportVideoEl.readyState >= 2 && exportVideoEl.videoWidth > 0) {
          const ok = drawMedia(exportVideoEl, exportVideoEl.videoWidth, exportVideoEl.videoHeight, elapsedSec);
          if (ok) videoFramesDrawn += 1;
        } else if (imgEl && imgEl.naturalWidth > 0) {
          drawMedia(imgEl, imgEl.naturalWidth, imgEl.naturalHeight, elapsedSec);
        }

        // Contrast scrim
        const grad = ctx.createLinearGradient(0, height * 0.52, 0, height);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.72)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        if (style.brandWatermark) {
          ctx.font = `600 ${Math.max(16, Math.round(width * 0.03))}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          ctx.textAlign = 'left';
          ctx.fillText(style.brandWatermark, Math.round(width * 0.05), Math.round(height * 0.05));
        }

        // Strictly skip drawing captions whenever captions are disabled
        if (shouldBurnCaptions && reel.captions.length > 0) {
          const captionTime = (elapsedSec / Math.max(0.1, renderSeconds)) * duration;
          const seg =
            reel.captions.find((c) => captionTime >= c.startSec && captionTime <= c.endSec) ??
            reel.captions[0];
          if (seg && seg.text.trim()) {
            const yPos = (style.verticalOffset / 100) * height;
            ctx.font = `700 ${exportFontPx}px ${style.fontFamily}`;
            ctx.textAlign = style.alignment;
            ctx.textBaseline = 'middle';

            const words = seg.text.split(' ');
            const lines: string[] = [];
            let line = '';
            for (const w of words) {
              const test = line ? `${line} ${w}` : w;
              if (ctx.measureText(test).width > maxTextW && line) {
                lines.push(line);
                line = w;
              } else {
                line = test;
              }
            }
            if (line) lines.push(line);

            const lineH = exportFontPx * 1.24;
            const xPos =
              style.alignment === 'left'
                ? padX
                : style.alignment === 'right'
                  ? width - padX
                  : width / 2;

            lines.forEach((txt, i) => {
              const ly = yPos + (i - (lines.length - 1) / 2) * lineH;
              if (style.preset === 'clean_box') {
                const tw = ctx.measureText(txt).width;
                const boxPad = Math.round(exportFontPx * 0.36);
                const bx =
                  style.alignment === 'left'
                    ? xPos - boxPad
                    : style.alignment === 'right'
                      ? xPos - tw - boxPad
                      : xPos - tw / 2 - boxPad;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
                ctx.fillRect(bx, ly - lineH * 0.48, tw + boxPad * 2, lineH * 0.96);
              }
              if (style.preset === 'bold_outline') {
                ctx.lineWidth = Math.max(4, Math.round(exportFontPx * 0.14));
                ctx.strokeStyle = '#020617';
                ctx.strokeText(txt, xPos, ly);
              }
              ctx.fillStyle = style.textColor;
              ctx.fillText(txt, xPos, ly);
            });
          }
        }
      };

      setExportStatus(
        exportVideoReady
          ? `Rendering video ${aspectMeta.id} · ${width}×${height}...`
          : `Rendering ${aspectMeta.id} · ${width}×${height}...`
      );
      paintFrame(0);

      const blobPromise = new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => reject(new Error('Recording failed.'));
        recorder.onstop = () => {
          const finalBlob = new Blob(chunks, { type: recorder.mimeType || preferredMime });
          if (finalBlob.size === 0) {
            reject(new Error('Recorded video was empty.'));
          } else {
            resolve(finalBlob);
          }
        };
      });

      const startPerf = performance.now();
      recorder.start(100);
      if (exportSourceNode?.buffer) {
        exportSourceNode.start(0);
      }

      await new Promise<void>((resolve) => {
        const tick = () => {
          if (stopLoop) return;
          const wallElapsed = (performance.now() - startPerf) / 1000;
          const videoElapsed =
            exportVideoEl && exportVideoReady && Number.isFinite(exportVideoEl.currentTime)
              ? Math.max(0, exportVideoEl.currentTime - startAt)
              : 0;
          const elapsed = Math.max(wallElapsed, videoElapsed);

          paintFrame(elapsed);

          const reachedEnd =
            elapsed >= renderSeconds || Boolean(exportVideoEl && exportVideoReady && exportVideoEl.ended);
          if (reachedEnd) {
            stopLoop = true;
            window.clearTimeout(pumpTimer);
            window.cancelAnimationFrame(rafId);
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
            resolve();
            return;
          }

          rafId = window.requestAnimationFrame(tick);
          window.clearTimeout(pumpTimer);
          pumpTimer = window.setTimeout(tick, 40);
        };
        tick();
      });

      const rawBlob = await blobPromise;
      let finalBlob = rawBlob;
      let finalMime = recorder.mimeType || preferredMime;

      let finalDurationSec = Math.max(1, Math.round(renderSeconds));

      // Convert raw MediaRecorder WebM into universally playable H.264 + AAC faststart MP4 with guaranteed audio & full duration
      if (rawBlob.size > 0 && rawBlob.size <= 38 * 1024 * 1024) {
        setExportStatus('Finalizing MP4 video & audio...');
        try {
          const params = new URLSearchParams({
            targetDuration: String(Math.max(1, Math.round(renderSeconds))),
            addMusicIfSilent: '1',
          });
          const remuxRes = await fetch(`/api/video/remux?${params.toString()}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: rawBlob,
          });
          if (remuxRes.ok) {
            const mp4Blob = await remuxRes.blob();
            if (mp4Blob.size > 0) {
              finalBlob = new Blob([mp4Blob], { type: 'video/mp4' });
              finalMime = 'video/mp4';
              const remuxDur = Number(remuxRes.headers.get('X-Render-Duration'));
              if (Number.isFinite(remuxDur) && remuxDur > 0) {
                finalDurationSec = Math.max(1, Math.round(remuxDur));
              }
              if (remuxRes.headers.get('X-Render-Has-Audio') === 'true') {
                audioAttached = true;
              }
            }
          }
        } catch (remuxErr) {
          console.warn('MP4 remux fallback to WebM:', remuxErr);
        }
      }

      return {
        blob: finalBlob,
        width,
        height,
        durationSec: finalDurationSec,
        audioAttached,
        hasMovingVideo: exportVideoReady && videoFramesDrawn > 1,
        captionsBurned: shouldBurnCaptions,
        mimeType: finalMime,
      };
    } finally {
      stopLoop = true;
      window.clearTimeout(pumpTimer);
      window.cancelAnimationFrame(rafId);
      if (exportVideoEl) {
        exportVideoEl.pause();
        exportVideoEl.src = '';
        exportVideoEl.remove();
      }
      try {
        exportSourceNode?.stop();
      } catch {
        // already stopped
      }
      if (exportAudioCtx) {
        void exportAudioCtx.close();
      }
    }
  };

  const handleOpenExportModal = () => {
    setExportError('');
    setIsExportModalOpen(true);
  };

  const handleConfirmExport = async (
    requestedFormat: ExportVideoFormat,
    quality: ExportQuality
  ) => {
    if (isExporting || isSavingVideo) return;
    setIsExporting(true);
    setJustSavedVideo(false);
    setExportError('');
    setReadyExport(null);

    try {
      const targetDims = resolveExportDimensions(aspectMeta.width, aspectMeta.height, quality);
      const fmtMeta = getExportFormatMeta(requestedFormat);
      const ratioSlug = aspectMeta.id.replace(':', 'x');
      const baseFilename = `${reel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36) || 'reel'}-${ratioSlug}`;
      const shouldBurnCaptions = showCaptions !== undefined ? showCaptions : isReelCaptionsVisible(reel.id);

      let voiceBlob: Blob | null = null;
      if (captionVoiceEnabled) {
        let voiceUrl = cachedOrDubbedVoice;
        if (!voiceUrl) {
          setExportStatus('Generating caption voice...');
          voiceUrl = await ensureVoiceoverUrl();
        }
        if (voiceUrl) {
          try {
            const voiceRes = await fetch(voiceUrl);
            if (voiceRes.ok) voiceBlob = await voiceRes.blob();
          } catch {
            voiceBlob = null;
          }
        }
      }

      const activeExportCues = sfxCues.filter((c) => !c.muted);
      const sfxCuePayload = activeExportCues
        .filter((c) => !isCustomSfxId(c.sfxId))
        .map((c) => ({ sfxId: c.sfxId, triggerSec: c.triggerSec }));
      const customSfxExportBlob =
        reel.localVideoUrl && customSfxBlobs && activeExportCues.some((c) => isCustomSfxId(c.sfxId))
          ? await buildCustomSfxMixWav({
              cues: activeExportCues,
              customBlobs: customSfxBlobs,
              durationSec: duration,
              sfxVolume: effectiveMixerPrefs.sfxVolume,
            })
          : null;
      const overlayNoDuck = !voiceBlob && (sfxCuePayload.length > 0 || Boolean(customSfxExportBlob));

      // Direct staged path for YouTube/sample reels (zero browser re-upload, smooth zoompan motion + audio)
      if (!reel.localVideoUrl) {
        setExportStatus(
          `Rendering ${fmtMeta.label} (${targetDims.width}×${targetDims.height}) · ${formatTimecode(duration)}...`
        );
        const staged = await stageCardRenderViaServer(
          {
            thumbnailUrl: reel.thumbnailUrl,
            voiceBlob,
            overlayNoDuck,
            voiceVolume: effectiveMixerPrefs.voiceVolume,
            musicVolume: effectiveMixerPrefs.musicVolume,
            sfxCues: sfxCuePayload,
            sfxVolume: effectiveMixerPrefs.sfxVolume,
            width: targetDims.width,
            height: targetDims.height,
            durationSec: duration,
            focalX,
            focalY,
            videoScale,
            fitMode,
            burnCaptions: shouldBurnCaptions,
            format: requestedFormat,
            captionStyle: {
              fontSize: style.fontSize,
              textColor: style.textColor,
              accentColor: style.accentColor,
              preset: style.preset,
              alignment: style.alignment,
              verticalOffset: style.verticalOffset,
              brandWatermark: style.brandWatermark,
            },
            captions: reel.captions,
          },
          `${baseFilename}.${requestedFormat}`
        );
        const readyItem = registerStagedDownload({
          id: staged.token,
          filename: staged.filename,
          url: staged.downloadUrl,
          sizeBytes: staged.size,
          contentType: staged.contentType || fmtMeta.mimeType,
          durationSec: Math.round(staged.durationSec || duration),
          hasAudio: Boolean(staged.hasAudio),
          expiresAt: staged.expiresAt,
        });
        setReadyExport(readyItem);
        setExportStatus(
          staged.hasAudio
            ? `Ready: ${aspectMeta.id} ${fmtMeta.label} · ${formatTimecode(Math.round(staged.durationSec || duration))} with audio`
            : `Ready: ${aspectMeta.id} ${fmtMeta.label} · ${formatTimecode(Math.round(staged.durationSec || duration))}`
        );
        return;
      }

      // Uploaded/attached video: stage directly via server ffmpeg when within limit
      const sourceRes = await fetch(reel.localVideoUrl);
      if (sourceRes.ok) {
        const sourceBlob = await sourceRes.blob();
        if (sourceBlob.size > 0 && sourceBlob.size <= 75 * 1024 * 1024) {
          let backgroundBlob: Blob | null = null;
          let backgroundMediaType: 'image' | 'video' | undefined;
          if (reel.visualMediaUrl && reel.visualMediaType) {
            try {
              const bgRes = await fetch(reel.visualMediaUrl);
              if (bgRes.ok) {
                backgroundBlob = await bgRes.blob();
                backgroundMediaType = reel.visualMediaType;
              }
            } catch {
              backgroundBlob = null;
            }
          }
          setExportStatus(
            `Rendering ${fmtMeta.label} (${targetDims.width}×${targetDims.height}) · ${formatTimecode(duration)}...`
          );
          const staged = await stageReelViaServer(
            {
              sourceBlob,
              voiceBlob,
              overlayNoDuck,
              sourceVolume: effectiveMixerPrefs.sourceVolume,
              voiceVolume: effectiveMixerPrefs.voiceVolume,
              musicVolume: effectiveMixerPrefs.musicVolume,
              customSfxBlob: customSfxExportBlob,
              sfxCues: sfxCuePayload,
              sfxVolume: effectiveMixerPrefs.sfxVolume,
              backgroundBlob,
              backgroundMediaType,
              width: targetDims.width,
              height: targetDims.height,
              startSec: reel.startSec || 0,
              durationSec: duration,
              focalX,
              focalY,
              videoScale,
              fitMode,
              audioPreset,
              burnCaptions: shouldBurnCaptions,
              format: requestedFormat,
              captionStyle: {
                fontSize: style.fontSize,
                textColor: style.textColor,
                accentColor: style.accentColor,
                preset: style.preset,
                alignment: style.alignment,
                verticalOffset: style.verticalOffset,
                brandWatermark: style.brandWatermark,
              },
              captions: reel.captions,
            },
            `${baseFilename}.${requestedFormat}`
          );
          const readyItem = registerStagedDownload({
            id: staged.token,
            filename: staged.filename,
            url: staged.downloadUrl,
            sizeBytes: staged.size,
            contentType: staged.contentType || fmtMeta.mimeType,
            durationSec: Math.round(staged.durationSec || duration),
            hasAudio: Boolean(staged.hasAudio),
            expiresAt: staged.expiresAt,
          });
          setReadyExport(readyItem);
          setExportStatus(
            staged.hasAudio
              ? `Ready: ${aspectMeta.id} ${fmtMeta.label} · ${formatTimecode(Math.round(staged.durationSec || duration))} with audio`
              : `Ready: ${aspectMeta.id} ${fmtMeta.label} · ${formatTimecode(Math.round(staged.durationSec || duration))}`
          );
          return;
        }
      }

      // Fallback for oversized local video (>75MB)
      const rendered = await renderFinalVideoBlob(requestedFormat, targetDims);
      const ext = getVideoExtension(rendered.mimeType);
      const filename = `${baseFilename}.${ext}`;
      setExportStatus('Preparing download...');
      const readyItem = await stageAndDownloadBlob(rendered.blob, filename);
      setReadyExport({
        ...readyItem,
        durationSec: rendered.durationSec,
        hasAudio: rendered.audioAttached,
      });
      setExportStatus(
        rendered.audioAttached
          ? `Ready: ${aspectMeta.id} ${ext.toUpperCase()} · ${formatTimecode(rendered.durationSec)} with audio`
          : `Ready: ${aspectMeta.id} ${ext.toUpperCase()} · ${formatTimecode(rendered.durationSec)}`
      );
    } catch (error) {
      console.error('Export failed:', error);
      const msg = error instanceof Error ? error.message : 'Export unavailable';
      setExportError(msg);
      setExportStatus(msg.slice(0, 100));
      window.setTimeout(() => setExportStatus(''), 5000);
    } finally {
      setIsExporting(false);
    }
  };

  const handleSaveFinalVideo = async () => {
    if (!onSaveVideo || isExporting || isSavingVideo) return;
    setIsSavingVideo(true);
    setJustSavedVideo(false);
    setReadyExport(null);
    try {
      const rendered = await renderFinalVideoBlob();
      const now = new Date().toISOString();
      const record: SavedVideoRecord = {
        id: `saved_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ownerId,
        reelId: reel.id,
        title: reel.title,
        aspectRatio: aspectMeta.id,
        width: rendered.width,
        height: rendered.height,
        durationSec: rendered.durationSec,
        fileSizeBytes: rendered.blob.size,
        mimeType: rendered.mimeType,
        thumbnailUrl: reel.thumbnailUrl || '',
        captionsEnabled: rendered.captionsBurned,
        captionVoiceEnabled,
        hasAudio: rendered.audioAttached,
        hasMovingVideo: rendered.hasMovingVideo,
        youtubeVideoId: hasYouTubeVideo ? youtubeVideoId : null,
        startSec: reel.startSec || 0,
        focalX,
        focalY,
        videoScale,
        fitMode,
        audioPreset,
        captionStyle: {
          fontSize: style.fontSize,
          textColor: style.textColor,
          accentColor: style.accentColor,
          preset: style.preset,
          alignment: style.alignment,
          verticalOffset: style.verticalOffset,
          brandWatermark: style.brandWatermark,
        },
        captions: reel.captions,
        kept: false,
        sourceType: hasUploadedVideo ? 'uploaded' : hasYouTubeVideo ? 'youtube' : 'thumbnail',
        createdAt: now,
        updatedAt: now,
      };
      await onSaveVideo(record, rendered.blob);
      setJustSavedVideo(true);
      setExportStatus(
        `Saved ${aspectMeta.id} ${getVideoExtension(rendered.mimeType).toUpperCase()} · ${formatTimecode(rendered.durationSec)}`
      );
      window.setTimeout(() => {
        setExportStatus('');
        setJustSavedVideo(false);
      }, 6000);
    } catch (error) {
      console.error('Save final video failed:', error);
      const msg = error instanceof Error ? error.message : 'Could not save video';
      setExportStatus(msg.slice(0, 80));
      window.setTimeout(() => setExportStatus(''), 4000);
    } finally {
      setIsSavingVideo(false);
    }
  };

  const baseSizeScale =
    aspectMeta.id === '16:9' ? 0.64 : aspectMeta.id === '1:1' ? 0.78 : aspectMeta.id === '4:5' ? 0.88 : 1;
  const computedFontPx = compact
    ? Math.round(style.fontSize * 0.58 * baseSizeScale)
    : Math.round(style.fontSize * baseSizeScale);

  const animClass =
    animation === 'pop'
      ? 'caption-anim-pop'
      : animation === 'slide_up'
        ? 'caption-anim-slide_up'
        : animation === 'slide_left'
          ? 'caption-anim-slide_left'
          : animation === 'bounce'
            ? 'caption-anim-bounce'
            : animation === 'zoom_out'
              ? 'caption-anim-zoom_out'
              : animation === 'blur_in'
                ? 'caption-anim-blur_in'
                : animation === 'flip'
                  ? 'caption-anim-flip'
                  : animation === 'glow'
                    ? 'caption-anim-glow'
                    : animation === 'shake'
                      ? 'caption-anim-shake'
                      : animation === 'fade'
                        ? 'caption-anim-fade'
                        : '';

  const renderCaptionText = (seg: CaptionSegment) => {
    const emphasis = seg.emphasisWord?.trim().toLowerCase();
    const lines = seg.text.split(/\r?\n/);
    const allWords = seg.text.split(/\s+/).filter(Boolean);
    const totalWords = Math.max(1, allWords.length);
    const visibleWordLimit =
      animation === 'typewriter' && isPlaying
        ? Math.max(1, Math.ceil(totalWords * Math.min(1, captionProgress * 1.15)))
        : totalWords;
    const karaokeIdx = Math.min(
      totalWords - 1,
      Math.floor(captionProgress * totalWords)
    );
    let globalIdx = 0;

    return lines.map((line, lineIdx) => {
      const lineWords = line.length > 0 ? line.split(' ') : [];
      return (
        <React.Fragment key={`line-${lineIdx}`}>
          {lineWords.map((word, wordIdx) => {
            if (word.length === 0) {
              return <React.Fragment key={`sp-${lineIdx}-${wordIdx}`}>{' '}</React.Fragment>;
            }
            const thisIdx = globalIdx;
            globalIdx += 1;
            if (thisIdx >= visibleWordLimit) return null;
            const clean = word.replace(/[^a-zA-Z0-9'-]/g, '').toLowerCase();
            const isKaraokeActive = animation === 'karaoke' && thisIdx === karaokeIdx;
            const isEmphasized =
              (style.preset === 'highlight_active' && emphasis && clean === emphasis) ||
              isKaraokeActive;
            const isKaraokeFuture = animation === 'karaoke' && isPlaying && thisIdx > karaokeIdx;
            const isWave = animation === 'wave';

            return (
              <span
                key={`${lineIdx}-${wordIdx}-${word}`}
                className={`transition-all duration-150 ${
                  isEmphasized ? 'px-1.5 py-0.5 rounded-[4px] mx-0.5 inline-block' : ''
                } ${isWave ? 'caption-word-wave inline-block' : ''}`}
                style={{
                  backgroundColor: isEmphasized ? style.accentColor : undefined,
                  color: isEmphasized ? '#FFFFFF' : undefined,
                  opacity: isKaraokeFuture ? 0.55 : 1,
                  animationDelay: isWave ? `${thisIdx * 70}ms` : undefined,
                }}
              >
                {word}
                {wordIdx < lineWords.length - 1 ? ' ' : ''}
              </span>
            );
          })}
          {lineIdx < lines.length - 1 && <br />}
        </React.Fragment>
      );
    });
  };

  const captionContainerStyle: React.CSSProperties = {
    textAlign: style.alignment,
    fontFamily: style.fontFamily,
    fontSize: `${computedFontPx}px`,
    color: style.textColor,
    lineHeight: 1.2,
    whiteSpace: 'pre-line',
    textShadow:
      style.preset === 'bold_outline'
        ? '-2px -2px 0 #020617, 2px -2px 0 #020617, -2px 2px 0 #020617, 2px 2px 0 #020617, 0 4px 14px rgba(0,0,0,0.65)'
        : style.preset === 'minimal_shadow'
          ? '0 2px 12px rgba(0,0,0,0.82)'
          : '0 2px 8px rgba(0,0,0,0.5)',
  };

  const frameMaxWidth = compact
    ? 'max-w-[240px]'
    : aspectMeta.id === '16:9'
      ? 'max-w-full'
      : aspectMeta.id === '1:1'
        ? 'max-w-[360px]'
        : 'max-w-[330px]';

  const objectPosition = `${effectiveFocalX}% ${effectiveFocalY}%`;

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (isCaptionSelected) setIsCaptionSelected(false);
    if (!canDragFrame) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: effectiveFocalX,
      baseY: effectiveFocalY,
      moved: false,
      lastX: effectiveFocalX,
      lastY: effectiveFocalY,
    };
  };

  const handleCaptionPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canDragCaption) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    setIsCaptionSelected(true);
    onSelectActiveCaption?.(activeCaptionIndex);
    e.currentTarget.setPointerCapture(e.pointerId);
    captionDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: effectiveCaptionX,
      baseY: effectiveCaptionY,
      lastX: effectiveCaptionX,
      lastY: effectiveCaptionY,
      moved: false,
    };
  };

  const handleCaptionPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = captionDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !frameRef.current) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) <= 3) return;
    drag.moved = true;
    setIsDraggingCaption(true);
    const rect = frameRef.current.getBoundingClientRect();
    const nextX = Math.max(8, Math.min(92, drag.baseX + (dx / Math.max(1, rect.width)) * 100));
    const nextY = Math.max(8, Math.min(92, drag.baseY + (dy / Math.max(1, rect.height)) * 100));
    drag.lastX = nextX;
    drag.lastY = nextY;
    setDragCaptionPos({ x: nextX, y: nextY });
  };

  const handleCaptionPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = captionDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore release errors
    }
    captionDragRef.current = null;
    setIsDraggingCaption(false);
    if (drag.moved) {
      const rx = Math.round(drag.lastX);
      const ry = Math.round(drag.lastY);
      setDragCaptionPos({ x: rx, y: ry });
      onCaptionTransform?.({ horizontalOffset: rx, verticalOffset: ry });
    }
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !frameRef.current) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) <= 4) return;
    drag.moved = true;
    setIsDraggingFrame(true);
    const rect = frameRef.current.getBoundingClientRect();
    const nextX = Math.max(0, Math.min(100, drag.baseX - (dx / Math.max(1, rect.width)) * 100));
    const nextY = Math.max(0, Math.min(100, drag.baseY - (dy / Math.max(1, rect.height)) * 100));
    drag.lastX = nextX;
    drag.lastY = nextY;
    setDragFocal({ x: nextX, y: nextY });
  };

  const handleSurfacePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore release errors
    }
    dragRef.current = null;
    setIsDraggingFrame(false);
    if (drag.moved) {
      const rx = Math.round(drag.lastX);
      const ry = Math.round(drag.lastY);
      if (rx === Math.round(focalX) && ry === Math.round(focalY)) {
        setDragFocal(null);
      } else {
        setDragFocal({ x: rx, y: ry });
        onReposition?.(rx, ry);
      }
    } else if (e.type === 'pointerup') {
      void togglePlay();
    }
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!canResizeFrame || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const startDist = Math.max(24, Math.hypot(e.clientX - centerX, e.clientY - centerY));
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeRef.current = {
      pointerId: e.pointerId,
      centerX,
      centerY,
      startDist,
      baseScale: effectiveScale,
      lastScale: effectiveScale,
    };
    setIsResizingFrame(true);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const currentDist = Math.max(12, Math.hypot(e.clientX - r.centerX, e.clientY - r.centerY));
    const ratio = currentDist / r.startDist;
    const nextScale = Math.max(50, Math.min(300, r.baseScale * ratio));
    r.lastScale = nextScale;
    setDragScale(nextScale);
  };

  const handleResizePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore release errors
    }
    resizeRef.current = null;
    setIsResizingFrame(false);
    const rounded = Math.round(r.lastScale);
    if (rounded === Math.round(videoScale)) {
      setDragScale(null);
    } else {
      setDragScale(rounded);
      onResize?.(rounded);
    }
  };

  const progressPct = Math.max(0, Math.min(100, (currentTime / duration) * 100));
  const isDark = variant === 'dark';

  return (
    <div className="flex flex-col items-center w-full">
      {/* Hidden voiceover / dubbing audio element */}
      <audio
        ref={dubAudioRef}
        src={effectiveVoiceUrl || undefined}
        preload="auto"
        onTimeUpdate={handleVoiceTimeUpdate}
        className="hidden"
        onEnded={() => {
          if (!reel.localVideoUrl) {
            setIsPlaying(false);
            setCurrentTime(duration);
          }
        }}
      />

      <div
        ref={frameRef}
        className={`relative w-full overflow-hidden bg-slate-950 select-none transition-all duration-200 ${frameMaxWidth} ${
          compact ? 'rounded-xl shadow-md ring-1 ring-slate-900/10' : 'rounded-2xl shadow-[0_24px_50px_-12px_rgba(0,0,0,0.65)] ring-1 ring-white/15'
        }`}
        style={{
          aspectRatio: customCssAspectRatio || aspectMeta.cssRatio,
          backgroundColor: canvasBackgroundColor || '#020617',
        }}
      >
        {/* Optional blurred fill backdrop for fitMode === 'contain_blur' */}
        {fitMode === 'contain_blur' && (
          hasCustomVisual && reel.visualMediaType === 'image' && reel.visualMediaUrl ? (
            <img
              src={reel.visualMediaUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-60 pointer-events-none"
            />
          ) : !imgFailed && reel.thumbnailUrl ? (
            <img
              src={reel.thumbnailUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-60 pointer-events-none"
            />
          ) : null
        )}

        {/* Hidden audio/media playback element when source is an MP3/audio file */}
        {isAudioSource && reel.localVideoUrl && (
          <video
            ref={videoRef}
            src={reel.localVideoUrl}
            muted={isMuted}
            playsInline
            onTimeUpdate={handleVideoTimeUpdate}
            className="hidden"
          />
        )}

        {/* Media Layer */}
        {reel.localVideoUrl && !isAudioSource ? (
          <video
            ref={videoRef}
            src={reel.localVideoUrl}
            muted={isMuted}
            playsInline
            onTimeUpdate={handleVideoTimeUpdate}
            style={{
              objectPosition,
              transform: scaleFactor !== 1 ? `scale(${scaleFactor})` : undefined,
              transformOrigin: `${effectiveFocalX}% ${effectiveFocalY}%`,
            }}
            className={`relative w-full h-full ${fitMode === 'contain_blur' ? 'object-contain' : 'object-cover'}`}
          />
        ) : isAudioSource ? (
          hasCustomVisual && reel.visualMediaType === 'video' && reel.visualMediaUrl ? (
            <video
              ref={bgVideoRef}
              src={reel.visualMediaUrl}
              muted
              loop
              playsInline
              style={{
                objectPosition,
                transform: scaleFactor !== 1 ? `scale(${scaleFactor})` : undefined,
                transformOrigin: `${effectiveFocalX}% ${effectiveFocalY}%`,
              }}
              className={`relative w-full h-full ${fitMode === 'contain_blur' ? 'object-contain' : 'object-cover'}`}
            />
          ) : hasCustomVisual && reel.visualMediaType === 'image' && reel.visualMediaUrl ? (
            <img
              src={reel.visualMediaUrl}
              alt={reel.title}
              style={{
                objectPosition,
                transform: scaleFactor !== 1 ? `scale(${scaleFactor})` : undefined,
                transformOrigin: `${effectiveFocalX}% ${effectiveFocalY}%`,
              }}
              className={`relative w-full h-full ${
                fitMode === 'contain_blur' ? 'object-contain' : 'object-cover reel-ken-burns'
              } ${isPlaying ? '' : 'reel-ken-burns-paused'}`}
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/15 ring-1 ring-blue-400/30 flex items-center justify-center text-blue-300">
                <Music2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white line-clamp-2">{reel.title}</p>
                <p className="text-[11px] text-slate-400">
                  Audio track ready · Add an image or video backdrop
                </p>
              </div>
            </div>
          )
        ) : hasYouTubeVideo && !compact ? (
          <div className="relative w-full h-full overflow-hidden bg-black">
            <iframe
              ref={ytIframeRef}
              src={youtubeEmbedSrc}
              title={reel.title}
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={() => {
                setYtReady(true);
                const win = ytIframeRef.current?.contentWindow;
                win?.postMessage(
                  JSON.stringify({ event: 'listening', id: reel.id }),
                  'https://www.youtube.com'
                );
                sendYouTubeCommand('setVolume', [Math.round(Math.max(0, Math.min(1, volume)) * (effectiveVoiceUrl ? 0.28 : 1) * 100)]);
                sendYouTubeCommand(isMuted ? 'mute' : 'unMute');
              }}
              style={{
                left: `${effectiveFocalX}%`,
                top: `${effectiveFocalY}%`,
                transform: `translate(-${effectiveFocalX}%, -${effectiveFocalY}%) scale(${scaleFactor})`,
                transformOrigin: 'center center',
              }}
              className={`absolute border-0 pointer-events-none ${
                fitMode === 'contain_blur'
                  ? 'w-full aspect-video'
                  : aspectMeta.id === '9:16'
                    ? 'h-full w-[316%] max-w-none'
                    : aspectMeta.id === '4:5'
                      ? 'h-full w-[222%] max-w-none'
                      : aspectMeta.id === '1:1'
                        ? 'h-full w-[178%] max-w-none'
                        : 'w-full h-full'
              }`}
            />
          </div>
        ) : !imgFailed ? (
          <img
            src={reel.thumbnailUrl}
            alt={reel.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            style={{
              objectPosition,
              transform: scaleFactor !== 1 ? `scale(${scaleFactor})` : undefined,
              transformOrigin: `${effectiveFocalX}% ${effectiveFocalY}%`,
            }}
            className={`relative w-full h-full ${
              fitMode === 'contain_blur' ? 'object-contain' : 'object-cover reel-ken-burns'
            } ${isPlaying ? '' : 'reel-ken-burns-paused'}`}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 flex items-center justify-center p-6 text-center">
            <p className="text-sm font-medium text-slate-300">{reel.title}</p>
          </div>
        )}

        {/* Hidden synced A1 audio track elements */}
        {timelineAudioClips.map((clip) =>
          clip.url ? (
            <audio
              key={clip.id}
              ref={(el) => {
                if (el) timelineAudioRefs.current.set(clip.id, el);
                else timelineAudioRefs.current.delete(clip.id);
              }}
              src={clip.url}
              preload="auto"
              className="hidden"
            />
          ) : null
        )}

        {/* Active Premiere-style V1 Scene / Clip Override Layer */}
        {!showV1 && (
          <div
            className="absolute inset-0 z-[7] pointer-events-none"
            style={{ backgroundColor: canvasBackgroundColor || '#020617' }}
          />
        )}
        {showV1 && activeTimelineClip && (
          <div
            style={{
              opacity: Math.max(0.1, Math.min(1, activeTimelineClip.opacity ?? 1)),
              backgroundColor: activeTimelineClip.kind === 'blank' ? activeTimelineClip.color : '#000000',
            }}
            className="absolute inset-0 z-[4] overflow-hidden flex items-center justify-center"
          >
            {activeTimelineClip.kind === 'video' && activeTimelineClip.url ? (
              <video
                ref={timelineVideoRef}
                key={activeTimelineClip.id}
                src={activeTimelineClip.url}
                playsInline
                className="w-full h-full object-cover"
              />
            ) : activeTimelineClip.kind === 'image' && activeTimelineClip.url ? (
              <img
                key={activeTimelineClip.id}
                src={activeTimelineClip.url}
                alt={activeTimelineClip.label}
                className={`w-full h-full object-cover reel-ken-burns ${isPlaying ? '' : 'reel-ken-burns-paused'}`}
              />
            ) : (
              <div className="p-6 text-center select-none">
                <p className="text-lg font-bold tracking-tight text-white drop-shadow-sm">
                  {activeTimelineClip.label}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Automated B-roll Cutaway Layer (sits cleanly beneath captions & watermark) */}
        {showV2 && (() => {
          const activeBroll = brollClips.find(
            (c) => c.enabled && currentTime >= c.startSec && currentTime <= c.endSec
          );
          if (!activeBroll) return null;
          return (
            <div
              className={`absolute inset-0 z-[5] pointer-events-none overflow-hidden ${
                activeBroll.mediaType === 'vector'
                  ? 'bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-10'
                  : 'bg-black'
              }`}
            >
              {activeBroll.mediaType === 'video' ? (
                <video
                  key={activeBroll.url}
                  src={activeBroll.url}
                  muted
                  loop
                  playsInline
                  autoPlay={isPlaying}
                  className="w-full h-full object-cover"
                />
              ) : activeBroll.mediaType === 'vector' ? (
                <img
                  key={activeBroll.url}
                  src={activeBroll.url}
                  alt={activeBroll.title}
                  referrerPolicy="no-referrer"
                  className={`max-w-[78%] max-h-[68%] object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.45)] reel-ken-burns ${
                    isPlaying ? '' : 'reel-ken-burns-paused'
                  }`}
                />
              ) : (
                <img
                  key={activeBroll.url}
                  src={activeBroll.url}
                  alt={activeBroll.title}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover reel-ken-burns ${isPlaying ? '' : 'reel-ken-burns-paused'}`}
                />
              )}
              <span
                className={`absolute top-10 left-3 px-2 py-0.5 rounded bg-black/55 backdrop-blur-xs text-[9.5px] font-medium border ${
                  activeBroll.mediaType === 'vector'
                    ? 'text-indigo-200 border-indigo-300/40'
                    : 'text-teal-200 border-teal-300/30'
                }`}
              >
                {activeBroll.mediaType === 'vector' ? 'Vector' : 'B-roll'} · {activeBroll.keyword}
              </span>
            </div>
          );
        })()}

        {/* Measured Contrast Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/35 pointer-events-none" />

        {/* Platform Safe Zone Guides */}
        {showSafeZones && (
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-0 inset-x-0 h-[12%] border-b border-dashed border-sky-300/70 bg-sky-950/25 flex items-end justify-center pb-1">
              <span className="text-[10px] font-mono text-sky-100/90">Top UI safe zone</span>
            </div>
            <div className="absolute bottom-0 inset-x-0 h-[16%] border-t border-dashed border-sky-300/70 bg-sky-950/25 flex items-start justify-center pt-1">
              <span className="text-[10px] font-mono text-sky-100/90">Bottom controls zone</span>
            </div>
            {aspectMeta.id === '9:16' && (
              <div className="absolute right-0 top-[25%] bottom-[16%] w-[14%] border-l border-dashed border-sky-300/60 bg-sky-950/20" />
            )}
          </div>
        )}

        {/* Brand Watermark / Top Info */}
        {!compact && (
          <div className="absolute top-3.5 left-4 right-4 flex items-center justify-between text-[11px] font-mono text-white/90 pointer-events-none">
            <span className="truncate max-w-[68%] font-sans font-semibold tracking-tight drop-shadow-xs">
              {style.brandWatermark || reel.title}
            </span>
            <span className="tabular-nums text-white/75">{aspectMeta.id} · {formatTimecode(duration)}</span>
          </div>
        )}

        {/* Live Animated Caption Overlay (selectable & draggable on canvas) */}
        {captionsVisible && activeCaption && (
          <div
            role={canDragCaption ? 'button' : undefined}
            tabIndex={canDragCaption ? 0 : undefined}
            aria-label={canDragCaption ? 'Drag caption text to position on screen' : undefined}
            title={canDragCaption ? 'Click to select or drag to move caption text' : undefined}
            onPointerDown={canDragCaption ? handleCaptionPointerDown : undefined}
            onPointerMove={canDragCaption ? handleCaptionPointerMove : undefined}
            onPointerUp={canDragCaption ? handleCaptionPointerEnd : undefined}
            onPointerCancel={canDragCaption ? handleCaptionPointerEnd : undefined}
            onClick={canDragCaption ? (e) => e.stopPropagation() : undefined}
            onKeyDown={
              canDragCaption
                ? (e) => {
                    const step = e.shiftKey ? 5 : 2;
                    if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      onCaptionTransform?.({ horizontalOffset: Math.max(8, Math.round(captionX - step)) });
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      onCaptionTransform?.({ horizontalOffset: Math.min(92, Math.round(captionX + step)) });
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      onCaptionTransform?.({ verticalOffset: Math.max(8, Math.round(captionY - step)) });
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      onCaptionTransform?.({ verticalOffset: Math.min(92, Math.round(captionY + step)) });
                    } else if (e.key === 'Escape') {
                      setIsCaptionSelected(false);
                    }
                  }
                : undefined
            }
            className={`group/caption absolute select-none touch-none ${
              canDragCaption
                ? `z-[15] pointer-events-auto outline-none ${
                    isDraggingCaption ? 'cursor-grabbing' : 'cursor-move'
                  }`
                : 'z-[15] pointer-events-none'
            } ${
              isDraggingCaption ? '' : 'transition-[left,top,width] duration-150'
            }`}
            style={{
              left: `${effectiveCaptionX}%`,
              top: `${effectiveCaptionY}%`,
              width: `${captionMaxWidthPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            {canDragCaption && (
              <div
                className={`pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-mono font-semibold whitespace-nowrap shadow-sm transition-opacity ${
                  isDraggingCaption || isCaptionSelected
                    ? 'opacity-100'
                    : 'opacity-0 group-hover/caption:opacity-100'
                }`}
              >
                <Move className="w-2.5 h-2.5" />
                {isDraggingCaption
                  ? `X ${Math.round(effectiveCaptionX)}% · Y ${Math.round(effectiveCaptionY)}%`
                  : 'Drag text'}
              </div>
            )}
            <div
              key={`${activeCaptionIndex}-${animation}`}
              className={`px-2 break-words ${animClass} ${
                style.preset === 'clean_box' ? 'py-2 rounded-lg bg-slate-950/78 backdrop-blur-xs' : ''
              } ${
                canDragCaption
                  ? isCaptionSelected || isDraggingCaption
                    ? 'rounded-lg ring-2 ring-blue-500 ring-offset-1 ring-offset-black/20'
                    : 'rounded-lg group-hover/caption:ring-1 group-hover/caption:ring-dashed group-hover/caption:ring-white/80'
                  : ''
              }`}
              style={captionContainerStyle}
            >
              {renderCaptionText(activeCaption)}
            </div>
          </div>
        )}

        {/* Drag-to-reposition & Center Play Overlay */}
        {canDragFrame ? (
          <div
            role="button"
            tabIndex={0}
            aria-label={isPlaying ? 'Pause reel preview or drag to position video' : 'Play reel preview or drag to position video'}
            onPointerDown={handleSurfacePointerDown}
            onPointerMove={handleSurfacePointerMove}
            onPointerUp={handleSurfacePointerEnd}
            onPointerCancel={handleSurfacePointerEnd}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                void togglePlay();
              }
            }}
            className={`absolute inset-0 flex items-center justify-center group bg-transparent touch-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 ${
              isDraggingFrame ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <span
              className={`pointer-events-none w-13 h-13 rounded-full bg-black/55 backdrop-blur-sm ring-1 ring-white/25 text-white flex items-center justify-center transition-all duration-150 group-hover:scale-105 group-hover:bg-blue-600/90 ${
                isDraggingFrame
                  ? 'opacity-0 scale-90'
                  : isPlaying
                    ? 'opacity-0 group-hover:opacity-100'
                    : 'opacity-100'
              }`}
            >
              {isLoadingVoice ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-5 h-5" />
              ) : (
                <Play className="w-5 h-5 ml-0.5" />
              )}
            </span>

            {isResizingFrame ? (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-blue-600/90 backdrop-blur-sm ring-1 ring-white/25 text-[11px] font-mono tabular-nums text-white whitespace-nowrap">
                Size {Math.round(effectiveScale)}%
              </div>
            ) : isDraggingFrame ? (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-black/75 backdrop-blur-sm ring-1 ring-white/20 text-[11px] font-mono tabular-nums text-white whitespace-nowrap">
                X {Math.round(effectiveFocalX)}% · Y {Math.round(effectiveFocalY)}%
              </div>
            ) : (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-xs text-[10px] font-medium text-white/85 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                <Move className="w-3 h-3" />
                {canResizeFrame ? 'Drag to move · Corners to resize' : 'Drag to frame'}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause reel preview' : 'Play reel preview'}
            className="absolute inset-0 flex items-center justify-center group cursor-pointer bg-transparent"
          >
            <span
              className={`w-13 h-13 rounded-full bg-black/55 backdrop-blur-sm ring-1 ring-white/25 text-white flex items-center justify-center transition-all duration-150 group-hover:scale-105 group-hover:bg-blue-600/90 ${
                isPlaying ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'
              }`}
            >
              {isLoadingVoice ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-5 h-5" />
              ) : (
                <Play className="w-5 h-5 ml-0.5" />
              )}
            </span>
          </button>
        )}

        {/* Corner Resize Handles */}
        {canResizeFrame && (
          <>
            {(
              [
                { key: 'nw', pos: 'top-2 left-2', cursor: 'cursor-nwse-resize', label: 'Resize video from top-left corner' },
                { key: 'ne', pos: 'top-2 right-2', cursor: 'cursor-nesw-resize', label: 'Resize video from top-right corner' },
                { key: 'sw', pos: 'bottom-2 left-2', cursor: 'cursor-nesw-resize', label: 'Resize video from bottom-left corner' },
                { key: 'se', pos: 'bottom-2 right-2', cursor: 'cursor-nwse-resize', label: 'Resize video from bottom-right corner' },
              ] as const
            ).map((h) => (
              <button
                key={h.key}
                type="button"
                aria-label={h.label}
                title="Drag corner to resize video"
                onPointerDown={handleResizePointerDown}
                onPointerMove={handleResizePointerMove}
                onPointerUp={handleResizePointerEnd}
                onPointerCancel={handleResizePointerEnd}
                className={`absolute ${h.pos} z-20 w-4 h-4 rounded-sm bg-white/90 border-2 border-blue-600 shadow-sm touch-none transition-transform hover:scale-125 ${h.cursor} ${
                  isResizingFrame ? 'opacity-100 scale-110' : 'opacity-70 hover:opacity-100'
                }`}
              />
            ))}
          </>
        )}
      </div>

      {/* Transport & Export Controls */}
      {!compact && (
        <div className={`w-full mt-5 space-y-3 ${aspectMeta.id === '16:9' ? 'max-w-full' : 'max-w-[350px]'}`}>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isLoadingVoice}
              onClick={() => void togglePlay()}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-60 ${
                isDark
                  ? 'bg-white/10 hover:bg-white/18 text-white ring-1 ring-white/10'
                  : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {isLoadingVoice ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={currentTime}
              onChange={handleScrub}
              aria-label="Preview timeline"
              style={{
                background: isDark
                  ? `linear-gradient(to right, #3B82F6 ${progressPct}%, rgba(148,163,184,0.28) ${progressPct}%)`
                  : `linear-gradient(to right, #2563EB ${progressPct}%, #E2E8F0 ${progressPct}%)`,
              }}
              className={`flex-1 ${isDark ? 'range-dark' : ''}`}
            />
            <span
              className={`text-xs font-mono tabular-nums w-[78px] text-right shrink-0 ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {formatTimecode(currentTime)} / {formatTimecode(duration)}
            </span>
          </div>

          {/* Dedicated Volume Bar (always available for native video & AI voiceover) */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (isMuted) {
                  setIsMuted(false);
                  if (volume === 0) setVolume(0.8);
                } else {
                  setIsMuted(true);
                }
              }}
              aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
              className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                isDark
                  ? 'bg-white/10 hover:bg-white/18 text-slate-200 ring-1 ring-white/10'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : volume < 0.5 ? (
                <Volume1 className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                const next = Number(e.target.value);
                setVolume(next);
                if (next > 0 && isMuted) setIsMuted(false);
                if (next === 0) setIsMuted(true);
              }}
              aria-label="Reel volume"
              style={{
                background: isDark
                  ? `linear-gradient(to right, #38BDF8 ${(isMuted ? 0 : volume) * 100}%, rgba(148,163,184,0.28) ${(isMuted ? 0 : volume) * 100}%)`
                  : `linear-gradient(to right, #0284C7 ${(isMuted ? 0 : volume) * 100}%, #E2E8F0 ${(isMuted ? 0 : volume) * 100}%)`,
              }}
              className={`w-24 shrink-0 ${isDark ? 'range-dark' : ''}`}
            />
            <span
              className={`text-[11px] font-mono tabular-nums w-8 shrink-0 ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {isMuted ? '0%' : `${Math.round(volume * 100)}%`}
            </span>
            <span
              className={`text-[11px] truncate flex-1 text-right ${
                voiceError
                  ? isDark
                    ? 'text-amber-300'
                    : 'text-amber-700'
                  : isDark
                    ? 'text-slate-400'
                    : 'text-slate-500'
              }`}
            >
              {voiceError
                ? voiceError
                : isLoadingVoice
                  ? 'Generating voice...'
                  : hasYouTubeVideo
                    ? captionVoiceEnabled
                      ? 'Voice + YouTube music'
                      : 'YouTube audio'
                    : hasUploadedVideo
                      ? captionVoiceEnabled
                        ? 'Voice + video sound'
                        : 'Original video audio'
                      : reel.dubbedLanguage
                        ? `Dubbed · ${reel.dubbedLanguage}`
                        : captionVoiceEnabled
                          ? effectiveVoiceUrl
                            ? 'Caption voice ready'
                            : 'Caption voice on'
                          : 'Caption voice off'}
            </span>
          </div>

          {/* Captions & Caption Voice Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleCaptions}
                aria-pressed={captionsVisible}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  captionsVisible
                    ? isDark
                      ? 'bg-blue-600/25 text-blue-200 ring-1 ring-blue-400/40 hover:bg-blue-600/35'
                      : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                    : isDark
                      ? 'bg-white/8 text-slate-300 ring-1 ring-white/12 hover:bg-white/14'
                      : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {captionsVisible ? <Captions className="w-3.5 h-3.5" /> : <CaptionsOff className="w-3.5 h-3.5" />}
                {captionsVisible ? 'Captions: On' : 'Captions: Off'}
              </button>
              <button
                type="button"
                onClick={() => void handleToggleCaptionVoice()}
                aria-pressed={captionVoiceEnabled}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  captionVoiceEnabled
                    ? isDark
                      ? 'bg-blue-600/25 text-blue-200 ring-1 ring-blue-400/40 hover:bg-blue-600/35'
                      : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                    : isDark
                      ? 'bg-white/8 text-slate-300 ring-1 ring-white/12 hover:bg-white/14'
                      : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {captionVoiceEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                {captionVoiceEnabled ? 'Caption voice: On' : 'Caption voice: Off'}
              </button>
            </div>
            <span className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {!captionsVisible
                ? 'Captions hidden'
                : hasSourceAudio
                  ? captionVoiceEnabled
                    ? 'Original music ducked'
                    : 'Using original sound'
                  : captionVoiceEnabled
                    ? 'Reads captions aloud'
                    : 'Muted narration'}
            </span>
          </div>

          {enableExport && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs truncate ${
                    justSavedVideo
                      ? isDark
                        ? 'text-emerald-300'
                        : 'text-emerald-700'
                      : isDark
                        ? 'text-slate-400'
                        : 'text-slate-500'
                  }`}
                >
                  {exportStatus ||
                    (reel.dubbedLanguage
                      ? `${aspectMeta.id} · Dubbed (${reel.dubbedLanguage})`
                      : `${aspectMeta.id} · ${fitMode === 'cover' ? 'Smart crop' : 'Fit + blur'}`)}
                </span>
                {justSavedVideo && onOpenSavedVideos && (
                  <button
                    type="button"
                    onClick={onOpenSavedVideos}
                    className={`text-xs font-semibold underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer ${
                      isDark ? 'text-blue-300 hover:text-blue-200' : 'text-blue-600 hover:text-blue-700'
                    }`}
                  >
                    View saved
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {onSaveVideo && (
                  <button
                    type="button"
                    disabled={isExporting || isSavingVideo}
                    onClick={() => void handleSaveFinalVideo()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {isSavingVideo ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : justSavedVideo ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    {isSavingVideo ? 'Saving...' : justSavedVideo ? 'Saved' : 'Save video'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isExporting || isSavingVideo}
                  onClick={handleOpenExportModal}
                  className={`${onSaveVideo ? '' : 'w-full '}inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isDark
                      ? 'bg-white/12 text-white hover:bg-white/20 ring-1 ring-white/12'
                      : 'text-slate-700 bg-white border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {isExporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  {isExporting ? 'Exporting...' : `Download ${aspectMeta.id}`}
                </button>
              </div>
              {(isAudioSource || hasCustomVisual) && onAttachVisualMedia && (
                <div className="space-y-1.5 pt-0.5">
                  <input
                    ref={attachVisualInputRef}
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setIsAttachingVisual(true);
                      setExportError('');
                      void Promise.resolve(onAttachVisualMedia(reel.id, file))
                        .catch((err) => {
                          setExportError(err instanceof Error ? err.message : 'Could not attach image or video.');
                        })
                        .finally(() => setIsAttachingVisual(false));
                    }}
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isAttachingVisual || isExporting || isSavingVideo}
                      onClick={() => attachVisualInputRef.current?.click()}
                      className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                        isDark
                          ? 'bg-blue-500/15 text-blue-200 ring-1 ring-blue-400/30 hover:bg-blue-500/25'
                          : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                      }`}
                    >
                      {isAttachingVisual ? (
                        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                      ) : (
                        <ImagePlus className="w-3 h-3 shrink-0" />
                      )}
                      <span className="truncate">
                        {isAttachingVisual
                          ? 'Uploading...'
                          : hasCustomVisual
                            ? `Replace ${reel.visualMediaType === 'video' ? 'video' : 'image'}${reel.visualMediaName ? ` (${reel.visualMediaName})` : ''}`
                            : 'Add image or video for audio reel'}
                      </span>
                    </button>
                    {hasCustomVisual && onRemoveVisualMedia && (
                      <button
                        type="button"
                        disabled={isAttachingVisual || isExporting || isSavingVideo}
                        title="Remove background image or video"
                        onClick={() => void Promise.resolve(onRemoveVisualMedia(reel.id))}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
                          isDark
                            ? 'bg-white/10 text-slate-300 hover:bg-red-500/20 hover:text-red-200'
                            : 'bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-600'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
              {hasYouTubeVideo && (
                <div className="space-y-2 pt-0.5">
                  <p className={`text-[10px] leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    YouTube links cannot download raw video/audio streams. Exported files contain the framed thumbnail with smooth motion, captions, and synth music.
                  </p>
                  {onAttachSourceVideo && (
                    <>
                      <input
                        ref={attachVideoInputRef}
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setIsAttachingVideo(true);
                          void Promise.resolve(onAttachSourceVideo(reel.id, file))
                            .catch((err) => {
                              setExportError(err instanceof Error ? err.message : 'Could not attach video file.');
                            })
                            .finally(() => setIsAttachingVideo(false));
                        }}
                      />
                      <button
                        type="button"
                        disabled={isAttachingVideo || isExporting || isSavingVideo}
                        onClick={() => attachVideoInputRef.current?.click()}
                        className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                          isDark
                            ? 'bg-blue-500/15 text-blue-200 ring-1 ring-blue-400/30 hover:bg-blue-500/25'
                            : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                        }`}
                      >
                        {isAttachingVideo && <Loader2 className="w-3 h-3 animate-spin" />}
                        {isAttachingVideo ? 'Attaching video...' : 'Attach original video file for real audio & footage'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <DownloadFormatModal
        open={isExportModalOpen}
        title={reel.title}
        aspectRatioLabel={aspectMeta.id}
        durationSec={duration}
        baseWidth={aspectMeta.width}
        baseHeight={aspectMeta.height}
        defaultFormat="mp4"
        isProcessing={isExporting}
        statusText={exportStatus}
        errorText={exportError}
        readyItem={readyExport}
        onClearReady={() => setReadyExport(null)}
        onClose={() => {
          if (!isExporting) setIsExportModalOpen(false);
        }}
        onConfirm={(format, quality) => void handleConfirmExport(format, quality)}
      />
    </div>
  );
}
