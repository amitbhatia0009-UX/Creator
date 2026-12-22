import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Mic, MicOff, Pause, Play, Volume1, Volume2, VolumeX } from 'lucide-react';
import {
  ASPECT_RATIO_OPTIONS,
  type CaptionSegment,
  type CaptionStyle,
  type ReelRecord,
} from '../types';
import { formatTimecode } from '../lib/validation';
import { getExistingAudioChain, getOrCreateAudioChain } from '../lib/audioMaster';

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
  enableExport?: boolean;
}

export function ReelCanvasPreview({
  reel,
  compact = false,
  showSafeZones = false,
  variant = 'light',
  onTimeUpdate,
  externalSeekSec,
  enableExport = false,
}: ReelCanvasPreviewProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [generatedVoiceUrl, setGeneratedVoiceUrl] = useState('');
  const [isLoadingVoice, setIsLoadingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dubAudioRef = useRef<HTMLAudioElement | null>(null);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const duration = Math.max(5, reel.durationSec || 30);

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
  const [ytReady, setYtReady] = useState(false);

  const style: CaptionStyle = reel.captionStyle;
  const aspectMeta =
    ASPECT_RATIO_OPTIONS.find((a) => a.id === (style.aspectRatio || '9:16')) ??
    ASPECT_RATIO_OPTIONS[0];
  const animation = style.animation || 'pop';
  const fitMode = style.fitMode || 'cover';
  const focalX = style.focalX ?? 50;
  const focalY = style.focalY ?? 45;
  const audioPreset = style.audioPreset || 'studio_voice';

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
    setYtReady(false);
    setGeneratedVoiceUrl(narrationCache.get(cacheKey) || '');
    setCaptionVoiceEnabled(Boolean(reel.dubbedAudioUrl) || readVoicePref(hasSourceAudio));
    if (videoRef.current && reel.localVideoUrl) {
      videoRef.current.currentTime = reel.startSec || 0;
    }
    if (dubAudioRef.current) {
      dubAudioRef.current.pause();
      dubAudioRef.current.currentTime = 0;
    }
  }, [reel.id, reel.thumbnailUrl, reel.localVideoUrl, reel.startSec, reel.dubbedAudioUrl, cacheKey, hasSourceAudio]);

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

  // Keep native video, YouTube embed, & caption voiceover volume/mute synced (duck source music when caption voice is active)
  useEffect(() => {
    const safeVol = Math.max(0, Math.min(1, volume));
    const duckFactor = effectiveVoiceUrl ? 0.28 : 1;
    const sourceVol = safeVol * duckFactor;

    if (videoRef.current) {
      videoRef.current.volume = sourceVol;
      videoRef.current.muted = isMuted;
    }
    if (hasYouTubeVideo && ytReady) {
      sendYouTubeCommand('setVolume', [Math.round(sourceVol * 100)]);
      sendYouTubeCommand(isMuted ? 'mute' : 'unMute');
    }
    if (dubAudioRef.current) {
      dubAudioRef.current.volume = safeVol;
      dubAudioRef.current.muted = isMuted || !captionVoiceEnabled;
    }
  }, [volume, isMuted, effectiveVoiceUrl, captionVoiceEnabled, hasYouTubeVideo, ytReady, sendYouTubeCommand, reel.localVideoUrl]);

  // Update Web Audio mastering preset ONLY if chain was already attached during user play gesture
  // (never call createMediaElementSource on mount or the AudioContext starts suspended and mutes audio)
  useEffect(() => {
    if (videoRef.current) {
      getExistingAudioChain(videoRef.current)?.applyPreset(audioPreset);
    }
  }, [audioPreset]);

  useEffect(() => {
    if (externalSeekSec === null || externalSeekSec === undefined) return;
    const clamped = Math.max(0, Math.min(duration, externalSeekSec));
    setCurrentTime(clamped);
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

  const handleVideoTimeUpdate = () => {
    if (!videoRef.current) return;
    const rel = videoRef.current.currentTime - (reel.startSec || 0);
    if (rel >= duration) {
      videoRef.current.currentTime = reel.startSec || 0;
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

  // Export WebM at the exact selected platform aspect ratio with burned-in captions & watermark
  const handleExportWebM = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportStatus(`Rendering ${aspectMeta.id}...`);
    try {
      const width = aspectMeta.width;
      const height = aspectMeta.height;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      let imgEl: HTMLImageElement | null = null;
      if (!reel.localVideoUrl && reel.thumbnailUrl) {
        imgEl = new Image();
        imgEl.crossOrigin = 'anonymous';
        await new Promise<void>((resolve) => {
          if (!imgEl) return resolve();
          imgEl.onload = () => resolve();
          imgEl.onerror = () => resolve();
          imgEl.src = reel.thumbnailUrl;
        });
      }

      const videoStream = canvas.captureStream(24);
      const exportTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      // Mux real voiceover or source video audio track into the exported WebM file
      let exportAudioCtx: AudioContext | null = null;
      let exportSourceNode: AudioBufferSourceNode | null = null;
      let exportAudioDuration = 0;
      try {
        let audioUrlForExport = captionVoiceEnabled ? effectiveVoiceUrl : '';
        let audioOffsetSec = 0;
        if (!audioUrlForExport && reel.localVideoUrl) {
          audioUrlForExport = reel.localVideoUrl;
          audioOffsetSec = reel.startSec || 0;
        } else if (captionVoiceEnabled && !audioUrlForExport && !hasYouTubeVideo) {
          setExportStatus('Generating voice...');
          audioUrlForExport = await ensureVoiceoverUrl();
        }

        if (audioUrlForExport) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            exportAudioCtx = new AudioCtx();
            if (exportAudioCtx.state === 'suspended') {
              await exportAudioCtx.resume();
            }
            const res = await fetch(audioUrlForExport);
            const buf = await res.arrayBuffer();
            const decoded = await exportAudioCtx.decodeAudioData(buf);
            exportAudioDuration = Math.max(0, decoded.duration - audioOffsetSec);
            const dest = exportAudioCtx.createMediaStreamDestination();
            exportSourceNode = exportAudioCtx.createBufferSource();
            exportSourceNode.buffer = decoded;
            exportSourceNode.connect(dest);
            exportTracks.push(...dest.stream.getAudioTracks());
          }
        }
      } catch (audioErr) {
        console.warn('Could not attach audio track to export:', audioErr);
      }

      const combinedStream = new MediaStream(exportTracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';
      const recorder = new MediaRecorder(combinedStream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const renderSeconds =
        exportAudioDuration > 0 ? Math.min(Math.max(4, exportAudioDuration), 30) : Math.min(8, duration);
      setExportStatus(`Rendering ${aspectMeta.id}...`);
      const startPerf = performance.now();
      recorder.start();
      if (exportSourceNode?.buffer) {
        const offset = reel.localVideoUrl && !effectiveVoiceUrl ? reel.startSec || 0 : 0;
        exportSourceNode.start(0, Math.min(offset, Math.max(0, exportSourceNode.buffer.duration - 0.1)));
      }

      await new Promise<void>((resolve) => {
        const drawFrame = () => {
          const elapsed = (performance.now() - startPerf) / 1000;
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, width, height);

          const drawMedia = (src: CanvasImageSource, sw: number, sh: number) => {
            if (fitMode === 'contain_blur') {
              const bgScale = Math.max(width / sw, height / sh);
              ctx.save();
              ctx.filter = 'blur(24px) brightness(0.6)';
              ctx.drawImage(src, (width - sw * bgScale) / 2, (height - sh * bgScale) / 2, sw * bgScale, sh * bgScale);
              ctx.restore();
              const fgScale = Math.min(width / sw, height / sh);
              ctx.drawImage(src, (width - sw * fgScale) / 2, (height - sh * fgScale) / 2, sw * fgScale, sh * fgScale);
            } else {
              const zoom = 1 + (elapsed / renderSeconds) * 0.04;
              const scale = Math.max(width / sw, height / sh) * zoom;
              const dw = sw * scale;
              const dh = sh * scale;
              const dx = (width - dw) * (focalX / 100);
              const dy = (height - dh) * (focalY / 100);
              ctx.drawImage(src, dx, dy, dw, dh);
            }
          };

          if (reel.localVideoUrl && videoRef.current && videoRef.current.readyState >= 2) {
            drawMedia(videoRef.current, videoRef.current.videoWidth, videoRef.current.videoHeight);
          } else if (imgEl && imgEl.naturalWidth > 0) {
            drawMedia(imgEl, imgEl.naturalWidth, imgEl.naturalHeight);
          }

          // Contrast scrim
          const grad = ctx.createLinearGradient(0, height * 0.55, 0, height);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, 'rgba(0,0,0,0.72)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, width, height);

          if (style.brandWatermark) {
            ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
            ctx.fillStyle = 'rgba(255,255,255,0.82)';
            ctx.textAlign = 'left';
            ctx.fillText(style.brandWatermark, 28, 42);
          }

          const seg =
            reel.captions.find((c) => elapsed >= c.startSec && elapsed <= c.endSec) ??
            reel.captions[0];
          if (seg) {
            const fontScale = aspectMeta.id === '16:9' ? 1.1 : aspectMeta.id === '1:1' ? 1.25 : 1.4;
            const fontPx = Math.round(style.fontSize * fontScale);
            const yPos = (style.verticalOffset / 100) * height;
            ctx.font = `700 ${fontPx}px ${style.fontFamily}`;
            ctx.textAlign = style.alignment;
            ctx.textBaseline = 'middle';

            const words = seg.text.split(' ');
            const lines: string[] = [];
            let line = '';
            for (const w of words) {
              const test = line ? `${line} ${w}` : w;
              if (ctx.measureText(test).width > width - 80 && line) {
                lines.push(line);
                line = w;
              } else {
                line = test;
              }
            }
            if (line) lines.push(line);

            const lineH = fontPx * 1.24;
            const xPos =
              style.alignment === 'left'
                ? 40
                : style.alignment === 'right'
                  ? width - 40
                  : width / 2;

            lines.forEach((txt, i) => {
              const ly = yPos + (i - (lines.length - 1) / 2) * lineH;
              if (style.preset === 'clean_box') {
                const tw = ctx.measureText(txt).width;
                const bx =
                  style.alignment === 'left'
                    ? xPos - 14
                    : style.alignment === 'right'
                      ? xPos - tw - 14
                      : xPos - tw / 2 - 14;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
                ctx.fillRect(bx, ly - lineH * 0.48, tw + 28, lineH * 0.96);
              }
              if (style.preset === 'bold_outline') {
                ctx.lineWidth = 5;
                ctx.strokeStyle = '#020617';
                ctx.strokeText(txt, xPos, ly);
              }
              ctx.fillStyle = style.textColor;
              ctx.fillText(txt, xPos, ly);
            });
          }

          if (elapsed < renderSeconds) {
            requestAnimationFrame(drawFrame);
          } else {
            recorder.stop();
            resolve();
          }
        };
        drawFrame();
      });

      const blob = await new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      });
      try {
        exportSourceNode?.stop();
      } catch {
        // already stopped
      }
      if (exportAudioCtx) {
        void exportAudioCtx.close();
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const ratioSlug = aspectMeta.id.replace(':', 'x');
      a.download = `${reel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36) || 'reel'}-${ratioSlug}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      setExportStatus(`Exported ${aspectMeta.id}`);
      window.setTimeout(() => setExportStatus(''), 2500);
    } catch (error) {
      console.error('WebM export failed:', error);
      setExportStatus('Export unavailable');
      window.setTimeout(() => setExportStatus(''), 2500);
    } finally {
      setIsExporting(false);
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
        : animation === 'bounce'
          ? 'caption-anim-bounce'
          : animation === 'fade'
            ? 'caption-anim-fade'
            : '';

  const renderCaptionText = (seg: CaptionSegment) => {
    const emphasis = seg.emphasisWord?.trim().toLowerCase();
    const words = seg.text.split(' ');
    const visibleWordCount =
      animation === 'typewriter' && isPlaying
        ? Math.max(1, Math.ceil(words.length * Math.min(1, captionProgress * 1.15)))
        : words.length;
    const karaokeIdx = Math.min(
      words.length - 1,
      Math.floor(captionProgress * words.length)
    );

    return words.slice(0, visibleWordCount).map((word, idx) => {
      const clean = word.replace(/[^a-zA-Z0-9'-]/g, '').toLowerCase();
      const isKaraokeActive = animation === 'karaoke' && idx === karaokeIdx;
      const isEmphasized =
        (style.preset === 'highlight_active' && emphasis && clean === emphasis) ||
        isKaraokeActive;
      const isKaraokeFuture = animation === 'karaoke' && isPlaying && idx > karaokeIdx;

      return (
        <span
          key={`${idx}-${word}`}
          className={`transition-all duration-150 ${
            isEmphasized ? 'px-1.5 py-0.5 rounded-[4px] mx-0.5 inline-block' : ''
          }`}
          style={{
            backgroundColor: isEmphasized ? style.accentColor : undefined,
            color: isEmphasized ? '#FFFFFF' : undefined,
            opacity: isKaraokeFuture ? 0.55 : 1,
          }}
        >
          {word}
          {idx < visibleWordCount - 1 ? ' ' : ''}
        </span>
      );
    });
  };

  const captionContainerStyle: React.CSSProperties = {
    top: `${style.verticalOffset}%`,
    transform: 'translateY(-50%)',
    textAlign: style.alignment,
    fontFamily: style.fontFamily,
    fontSize: `${computedFontPx}px`,
    color: style.textColor,
    lineHeight: 1.16,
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

  const objectPosition = `${focalX}% ${focalY}%`;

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
        className={`relative w-full overflow-hidden bg-slate-950 select-none transition-all duration-200 ${frameMaxWidth} ${
          compact ? 'rounded-xl shadow-md ring-1 ring-slate-900/10' : 'rounded-2xl shadow-[0_24px_50px_-12px_rgba(0,0,0,0.65)] ring-1 ring-white/15'
        }`}
        style={{ aspectRatio: aspectMeta.cssRatio }}
      >
        {/* Optional blurred fill backdrop for fitMode === 'contain_blur' */}
        {fitMode === 'contain_blur' && !imgFailed && (
          <img
            src={reel.thumbnailUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-60 pointer-events-none"
          />
        )}

        {/* Media Layer */}
        {reel.localVideoUrl ? (
          <video
            ref={videoRef}
            src={reel.localVideoUrl}
            muted={isMuted}
            playsInline
            onTimeUpdate={handleVideoTimeUpdate}
            style={{ objectPosition }}
            className={`relative w-full h-full ${fitMode === 'contain_blur' ? 'object-contain' : 'object-cover'}`}
          />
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
              className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 border-0 pointer-events-none ${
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
            style={{ objectPosition }}
            className={`relative w-full h-full ${
              fitMode === 'contain_blur' ? 'object-contain' : 'object-cover reel-ken-burns'
            } ${isPlaying ? '' : 'reel-ken-burns-paused'}`}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 flex items-center justify-center p-6 text-center">
            <p className="text-sm font-medium text-slate-300">{reel.title}</p>
          </div>
        )}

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

        {/* Live Animated Caption Overlay */}
        {activeCaption && (
          <div
            className="absolute left-4 right-4 pointer-events-none transition-[top] duration-150"
            style={{ top: `${style.verticalOffset}%`, transform: 'translateY(-50%)' }}
          >
            <div
              key={`${activeCaptionIndex}-${animation}`}
              className={`px-2 ${animClass} ${
                style.preset === 'clean_box' ? 'py-2 rounded-lg bg-slate-950/78 backdrop-blur-xs' : ''
              }`}
              style={{ ...captionContainerStyle, position: 'static', transform: 'none' }}
            >
              {renderCaptionText(activeCaption)}
            </div>
          </div>
        )}

        {/* Center Play Tap Overlay */}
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

          {/* Caption Voice Enable / Disable Toggle */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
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
            <span className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {hasSourceAudio
                ? captionVoiceEnabled
                  ? 'Original music ducked'
                  : 'Using original sound'
                : captionVoiceEnabled
                  ? 'Reads captions aloud'
                  : 'Muted narration'}
            </span>
          </div>

          {enableExport && (
            <div className="flex items-center justify-between pt-1 gap-2">
              <span className={`text-xs truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {exportStatus ||
                  (reel.dubbedLanguage
                    ? `${aspectMeta.id} · Dubbed (${reel.dubbedLanguage})`
                    : `${aspectMeta.id} · ${fitMode === 'cover' ? 'Smart crop' : 'Fit + blur'}`)}
              </span>
              <button
                type="button"
                disabled={isExporting}
                onClick={handleExportWebM}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isDark
                    ? 'bg-white/12 text-white hover:bg-white/20 ring-1 ring-white/12'
                    : 'text-slate-700 bg-white border border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                {isExporting ? 'Exporting...' : `Export ${aspectMeta.id}`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
