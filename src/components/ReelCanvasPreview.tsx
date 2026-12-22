import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import {
  ASPECT_RATIO_OPTIONS,
  type CaptionSegment,
  type CaptionStyle,
  type ReelRecord,
} from '../types';
import { formatTimecode } from '../lib/validation';
import { getOrCreateAudioChain } from '../lib/audioMaster';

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
  const [currentTime, setCurrentTime] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dubAudioRef = useRef<HTMLAudioElement | null>(null);
  const duration = Math.max(5, reel.durationSec || 30);

  const style: CaptionStyle = reel.captionStyle;
  const aspectMeta =
    ASPECT_RATIO_OPTIONS.find((a) => a.id === (style.aspectRatio || '9:16')) ??
    ASPECT_RATIO_OPTIONS[0];
  const animation = style.animation || 'pop';
  const fitMode = style.fitMode || 'cover';
  const focalX = style.focalX ?? 50;
  const focalY = style.focalY ?? 45;
  const audioPreset = style.audioPreset || 'studio_voice';

  useEffect(() => {
    setImgFailed(false);
    setCurrentTime(0);
    setIsPlaying(false);
    if (videoRef.current && reel.localVideoUrl) {
      videoRef.current.currentTime = reel.startSec || 0;
    }
    if (dubAudioRef.current) {
      dubAudioRef.current.pause();
      dubAudioRef.current.currentTime = 0;
    }
  }, [reel.id, reel.thumbnailUrl, reel.localVideoUrl, reel.startSec, reel.dubbedAudioUrl]);

  // Apply real-time Web Audio mastering preset whenever user switches presets
  useEffect(() => {
    if (videoRef.current) {
      const chain = getOrCreateAudioChain(videoRef.current);
      chain?.applyPreset(audioPreset);
    }
  }, [audioPreset, reel.localVideoUrl]);

  useEffect(() => {
    if (externalSeekSec === null || externalSeekSec === undefined) return;
    const clamped = Math.max(0, Math.min(duration, externalSeekSec));
    setCurrentTime(clamped);
    if (videoRef.current && reel.localVideoUrl) {
      videoRef.current.currentTime = (reel.startSec || 0) + clamped;
    }
    if (dubAudioRef.current && reel.dubbedAudioUrl) {
      dubAudioRef.current.currentTime = Math.min(clamped, dubAudioRef.current.duration || clamped);
    }
  }, [externalSeekSec, duration, reel.localVideoUrl, reel.startSec, reel.dubbedAudioUrl]);

  // Smooth playback clock for sample stills (real <video> drives itself)
  useEffect(() => {
    if (!isPlaying || reel.localVideoUrl) return;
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
  }, [isPlaying, reel.localVideoUrl, duration]);

  useEffect(() => {
    onTimeUpdate?.(currentTime);
  }, [currentTime, onTimeUpdate]);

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

  const togglePlay = () => {
    if (reel.localVideoUrl && videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
        dubAudioRef.current?.pause();
        setIsPlaying(false);
      } else {
        const chain = getOrCreateAudioChain(videoRef.current);
        chain?.applyPreset(audioPreset);
        void chain?.resume();
        const targetStart = reel.startSec || 0;
        const targetEnd = targetStart + duration;
        if (videoRef.current.currentTime < targetStart || videoRef.current.currentTime >= targetEnd) {
          videoRef.current.currentTime = targetStart;
        }
        if (reel.dubbedAudioUrl && dubAudioRef.current) {
          videoRef.current.muted = true;
          dubAudioRef.current.currentTime = Math.max(0, videoRef.current.currentTime - targetStart);
          void dubAudioRef.current.play();
        } else {
          videoRef.current.muted = isMuted;
        }
        void videoRef.current.play();
        setIsPlaying(true);
      }
      return;
    }

    if (isPlaying) {
      dubAudioRef.current?.pause();
      setIsPlaying(false);
    } else {
      if (reel.dubbedAudioUrl && dubAudioRef.current) {
        dubAudioRef.current.currentTime = Math.min(currentTime, dubAudioRef.current.duration || 0);
        dubAudioRef.current.muted = isMuted;
        void dubAudioRef.current.play();
      }
      setIsPlaying(true);
    }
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

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (videoRef.current && reel.localVideoUrl) {
      videoRef.current.currentTime = (reel.startSec || 0) + next;
    }
    if (dubAudioRef.current && reel.dubbedAudioUrl) {
      dubAudioRef.current.currentTime = Math.min(next, dubAudioRef.current.duration || next);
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

      const stream = canvas.captureStream(24);
      const recorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm',
      });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const renderSeconds = Math.min(8, duration);
      const startPerf = performance.now();
      recorder.start();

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
      {reel.dubbedAudioUrl && (
        <audio
          ref={dubAudioRef}
          src={reel.dubbedAudioUrl}
          preload="auto"
          className="hidden"
          onEnded={() => {
            if (!reel.localVideoUrl) setIsPlaying(false);
          }}
        />
      )}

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
            muted={isMuted || Boolean(reel.dubbedAudioUrl)}
            playsInline
            onTimeUpdate={handleVideoTimeUpdate}
            style={{ objectPosition }}
            className={`relative w-full h-full ${fitMode === 'contain_blur' ? 'object-contain' : 'object-cover'}`}
          />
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
            {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
          </span>
        </button>
      </div>

      {/* Transport & Export Controls */}
      {!compact && (
        <div className={`w-full mt-5 space-y-3 ${aspectMeta.id === '16:9' ? 'max-w-full' : 'max-w-[350px]'}`}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                isDark
                  ? 'bg-white/10 hover:bg-white/18 text-white ring-1 ring-white/10'
                  : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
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
            {(reel.localVideoUrl || reel.dubbedAudioUrl) && (
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                  isDark
                    ? 'bg-white/10 hover:bg-white/18 text-white ring-1 ring-white/10'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}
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
