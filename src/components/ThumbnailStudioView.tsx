import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Sparkles, Upload } from 'lucide-react';
import { CAPTION_FONT_OPTIONS, type ReelRecord } from '../types';
import { downloadBlobFile } from '../lib/download';

type ThumbTemplate = 'split_impact' | 'editorial_dark' | 'bold_center' | 'spotlight_left';

type ThumbPlatformId =
  | 'youtube_16x9'
  | 'instagram_reels_9x16'
  | 'instagram_post_4x5'
  | 'instagram_square_1x1'
  | 'tiktok_9x16'
  | 'linkedin_landscape'
  | 'linkedin_square';

interface ThumbPlatformPreset {
  id: ThumbPlatformId;
  platform: string;
  format: string;
  ratioLabel: string;
  width: number;
  height: number;
  safeBottomPct?: number;
}

interface ConceptSuggestion {
  headline: string;
  kicker: string;
  template: string;
  accentColor: string;
}

interface ThumbnailStudioViewProps {
  reels: ReelRecord[];
  activeReelId: string;
}

const PLATFORM_PRESETS: ThumbPlatformPreset[] = [
  {
    id: 'youtube_16x9',
    platform: 'YouTube',
    format: 'Thumbnail',
    ratioLabel: '16:9',
    width: 1280,
    height: 720,
  },
  {
    id: 'instagram_reels_9x16',
    platform: 'Instagram',
    format: 'Reels cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.2,
  },
  {
    id: 'instagram_post_4x5',
    platform: 'Instagram',
    format: 'Feed post',
    ratioLabel: '4:5',
    width: 1080,
    height: 1350,
  },
  {
    id: 'instagram_square_1x1',
    platform: 'Instagram',
    format: 'Square',
    ratioLabel: '1:1',
    width: 1080,
    height: 1080,
  },
  {
    id: 'tiktok_9x16',
    platform: 'TikTok',
    format: 'Cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.22,
  },
  {
    id: 'linkedin_landscape',
    platform: 'LinkedIn',
    format: 'Video cover',
    ratioLabel: '1.91:1',
    width: 1200,
    height: 627,
  },
  {
    id: 'linkedin_square',
    platform: 'LinkedIn',
    format: 'Feed square',
    ratioLabel: '1:1',
    width: 1080,
    height: 1080,
  },
];

const TEMPLATES: Array<{ id: ThumbTemplate; label: string }> = [
  { id: 'split_impact', label: 'Split impact' },
  { id: 'editorial_dark', label: 'Editorial dark' },
  { id: 'bold_center', label: 'Bold center' },
  { id: 'spotlight_left', label: 'Spotlight left' },
];

const ACCENT_SWATCHES = ['#2563EB', '#EF4444', '#F59E0B', '#10B981', '#FFFFFF', '#0F172A'];

export function ThumbnailStudioView({ reels, activeReelId }: ThumbnailStudioViewProps) {
  const [selectedReelId, setSelectedReelId] = useState(activeReelId || reels[0]?.id || '');
  const selectedReel = useMemo(
    () => reels.find((r) => r.id === selectedReelId) ?? reels[0] ?? null,
    [reels, selectedReelId]
  );

  const [platformId, setPlatformId] = useState<ThumbPlatformId>('youtube_16x9');
  const activePreset = useMemo(
    () => PLATFORM_PRESETS.find((p) => p.id === platformId) ?? PLATFORM_PRESETS[0],
    [platformId]
  );

  const [template, setTemplate] = useState<ThumbTemplate>('split_impact');
  const [headline, setHeadline] = useState(
    selectedReel ? selectedReel.title.split(' ').slice(0, 4).join(' ').toUpperCase() : 'SHIP WITH CLARITY'
  );
  const [kicker, setKicker] = useState('NEW EPISODE');
  const [fontFamily, setFontFamily] = useState('"Anton", sans-serif');
  const [accentColor, setAccentColor] = useState('#2563EB');
  const [brightness, setBrightness] = useState(95);
  const [contrast, setContrast] = useState(112);
  const [vignette, setVignette] = useState(55);
  const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<ConceptSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [error, setError] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedReel) return;
    setHeadline(selectedReel.title.split(' ').slice(0, 4).join(' ').toUpperCase());
    setCustomImageUrl(null);
  }, [selectedReel?.id]);

  const bgUrl = customImageUrl || selectedReel?.thumbnailUrl || '';

  // Render platform-native thumbnail directly on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = activePreset.width;
    const H = activePreset.height;
    canvas.width = W;
    canvas.height = H;

    const aspect = W / H;
    const isPortrait = aspect < 0.9;
    const isSquare = aspect >= 0.9 && aspect <= 1.15;
    const isLandscape = aspect > 1.15;
    const minSide = Math.min(W, H);
    const padX = Math.round(W * (isLandscape ? 0.06 : 0.08));
    const safeBottomOffset = H * (activePreset.safeBottomPct ?? 0.08);
    let cancelled = false;

    const render = (img: HTMLImageElement | null) => {
      if (cancelled) return;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#0B1120';
      ctx.fillRect(0, 0, W, H);

      const isSplit = template === 'split_impact';

      // Draw background image cleanly tailored for portrait / square / landscape
      if (img && img.naturalWidth > 0) {
        ctx.save();
        ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
        if (isSplit && isLandscape) {
          const targetW = W * 0.56;
          const targetX = W * 0.44;
          const scale = Math.max(targetW / img.naturalWidth, H / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, targetX + (targetW - dw) / 2, (H - dh) / 2, dw, dh);
        } else if (isSplit && !isLandscape) {
          // Vertical / square split puts visual hero cleanly on top and editorial typography below
          const targetH = H * (isPortrait ? 0.54 : 0.56);
          const scale = Math.max(W / img.naturalWidth, targetH / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, (W - dw) / 2, (targetH - dh) / 2, dw, dh);
        } else {
          const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
        }
        ctx.restore();
      }

      // Template scrim overlays adapted to orientation
      if (isSplit && isLandscape) {
        const splitGrad = ctx.createLinearGradient(0, 0, W * 0.68, 0);
        splitGrad.addColorStop(0, '#0B1120');
        splitGrad.addColorStop(0.68, '#0B1120');
        splitGrad.addColorStop(1, 'rgba(11,17,32,0)');
        ctx.fillStyle = splitGrad;
        ctx.fillRect(0, 0, W, H);
      } else if (isSplit && !isLandscape) {
        const splitGrad = ctx.createLinearGradient(0, H * 0.25, 0, H * 0.62);
        splitGrad.addColorStop(0, 'rgba(11,17,32,0)');
        splitGrad.addColorStop(1, '#0B1120');
        ctx.fillStyle = splitGrad;
        ctx.fillRect(0, 0, W, H);
      } else if (template === 'editorial_dark') {
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, 'rgba(11,17,32,0.22)');
        grad.addColorStop(0.5, 'rgba(11,17,32,0.52)');
        grad.addColorStop(1, 'rgba(11,17,32,0.92)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      } else if (template === 'spotlight_left') {
        const grad = isLandscape
          ? ctx.createLinearGradient(0, 0, W * 0.85, 0)
          : ctx.createLinearGradient(0, H * 0.15, 0, H);
        grad.addColorStop(0, 'rgba(11,17,32,0.9)');
        grad.addColorStop(0.58, 'rgba(11,17,32,0.62)');
        grad.addColorStop(1, isLandscape ? 'rgba(11,17,32,0.1)' : 'rgba(11,17,32,0.88)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      } else {
        ctx.fillStyle = `rgba(11,17,32,${0.3 + vignette / 220})`;
        ctx.fillRect(0, 0, W, H);
      }

      // Edge vignette
      const vGrad = ctx.createRadialGradient(
        W / 2,
        H / 2,
        minSide * 0.28,
        W / 2,
        H / 2,
        Math.max(W, H) * 0.72
      );
      vGrad.addColorStop(0, 'rgba(0,0,0,0)');
      vGrad.addColorStop(1, `rgba(0,0,0,${vignette / 100})`);
      ctx.fillStyle = vGrad;
      ctx.fillRect(0, 0, W, H);

      // Adaptive typography scale & wrapping
      const isCentered = template === 'bold_center' || (isSplit && !isLandscape);
      const textX = isCentered ? W / 2 : padX;
      const textAlign: CanvasTextAlign = isCentered ? 'center' : 'left';
      const maxTextW =
        isSplit && isLandscape
          ? W * 0.48
          : isCentered
            ? W - padX * 2
            : isLandscape
              ? W * 0.56
              : W - padX * 2;

      const fontSize = Math.round(
        isLandscape
          ? minSide * (template === 'bold_center' ? 0.17 : 0.15)
          : isSquare
            ? minSide * 0.115
            : minSide * 0.125
      );
      const lineHeight = fontSize * 1.07;

      const words = (headline.trim() || 'VIDEO TITLE').split(/\s+/);
      ctx.font = `800 ${fontSize}px ${fontFamily}`;
      const lines: string[] = [];
      let line = '';
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxTextW && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
      const clampedLines = lines.slice(0, isPortrait ? 4 : 3);
      const totalTextH = clampedLines.length * lineHeight;

      const kickerH = Math.round(minSide * 0.062);
      const kickerGap = Math.round(minSide * 0.04);
      const safeKicker = kicker.trim().toUpperCase();
      const blockH = (safeKicker ? kickerH + kickerGap : 0) + totalTextH;

      let blockTopY: number;
      if (template === 'bold_center') {
        blockTopY = (H - blockH) / 2 - (activePreset.safeBottomPct ? H * 0.04 : 0);
      } else if (isSplit && !isLandscape) {
        blockTopY = H * (isPortrait ? 0.58 : 0.6) + Math.max(0, (H - safeBottomOffset - H * 0.58 - blockH) / 2);
      } else if (template === 'editorial_dark' || (!isLandscape && template === 'spotlight_left')) {
        blockTopY = H - safeBottomOffset - blockH - Math.round(minSide * 0.05);
      } else {
        blockTopY = (H - blockH) / 2;
      }

      // Draw kicker badge
      if (safeKicker) {
        const kickerFontPx = Math.round(minSide * 0.032);
        ctx.font = `700 ${kickerFontPx}px "Plus Jakarta Sans", sans-serif`;
        const kw = ctx.measureText(safeKicker).width + kickerH * 1.1;
        const kx = isCentered ? textX - kw / 2 : textX;
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.roundRect(kx, blockTopY, kw, kickerH, Math.max(6, Math.round(kickerH * 0.16)));
        ctx.fill();
        ctx.fillStyle = accentColor === '#FFFFFF' ? '#0F172A' : '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(safeKicker, kx + kw / 2, blockTopY + kickerH / 2 + 1);
      }

      // Draw headline
      const textStartY = blockTopY + (safeKicker ? kickerH + kickerGap : 0) + lineHeight / 2;
      ctx.font = `800 ${fontSize}px ${fontFamily}`;
      ctx.textAlign = textAlign;
      ctx.textBaseline = 'middle';
      clampedLines.forEach((l, i) => {
        const ly = textStartY + i * lineHeight;
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.fillText(l, textX + 4, ly + 6);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(l, textX, ly);
      });

      // Clean thin accent frame rule at bottom edge
      const barH = Math.max(10, Math.round(H * 0.012));
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, H - barH, W, barH);
    };

    if (!bgUrl) {
      render(null);
      return;
    }

    const img = new Image();
    if (/^https?:\/\//i.test(bgUrl)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => render(img);
    img.onerror = () => render(null);
    img.src = bgUrl;

    return () => {
      cancelled = true;
    };
  }, [
    activePreset,
    bgUrl,
    template,
    headline,
    kicker,
    fontFamily,
    accentColor,
    brightness,
    contrast,
    vignette,
  ]);

  const handleSuggestCopy = async () => {
    if (!selectedReel) return;
    setIsSuggesting(true);
    setError('');
    try {
      const res = await fetch('/api/ai/thumbnail-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: selectedReel.title,
          hook: selectedReel.hook,
          description: selectedReel.description,
        }),
      });
      const data = (await res.json()) as { concepts?: ConceptSuggestion[]; error?: string };
      if (!res.ok || !data.concepts) {
        throw new Error(data.error || 'Could not generate headline ideas.');
      }
      setSuggestions(data.concepts.slice(0, 3));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suggestion failed.');
    } finally {
      setIsSuggesting(false);
    }
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomImageUrl(url);
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const slug = (headline || 'thumbnail').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36);
    const platSlug = activePreset.id.replace(/_/g, '-');
    const filename = `${slug}-${platSlug}-${activePreset.width}x${activePreset.height}.png`;
    canvas.toBlob((blob) => {
      if (blob) {
        downloadBlobFile(blob, filename);
        return;
      }
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = filename;
      link.href = dataUrl;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      window.setTimeout(() => link.remove(), 150);
    }, 'image/png');
  };

  const isPortraitStage = activePreset.height > activePreset.width;
  const isSquareStage = activePreset.height === activePreset.width;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            Thumbnails
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Create ready-to-upload covers for YouTube, Instagram, TikTok, and LinkedIn in exact platform sizes.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={isSuggesting || !selectedReel}
            onClick={handleSuggestCopy}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200/90 rounded-lg hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Sparkles className="w-4 h-4 text-blue-600" />
            {isSuggesting ? 'Drafting ideas...' : 'Suggest headlines'}
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer shadow-xs transition-colors"
          >
            <Download className="w-4 h-4" />
            Download PNG
          </button>
        </div>
      </div>

      {/* Platform Format Selector */}
      <div className="flex flex-wrap items-center gap-2">
        {PLATFORM_PRESETS.map((preset) => {
          const selected = preset.id === platformId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setPlatformId(preset.id)}
              className={`px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap border ${
                selected
                  ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50 font-medium'
              }`}
            >
              <span>{preset.platform} {preset.format}</span>
              <span
                className={`ml-1.5 font-mono tabular-nums text-[11px] ${
                  selected ? 'text-slate-300' : 'text-slate-400'
                }`}
              >
                {preset.ratioLabel}
              </span>
            </button>
          );
        })}
      </div>

      {error && <p className="text-sm text-red-600 font-medium">{error}</p>}

      {suggestions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {suggestions.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setHeadline(item.headline.toUpperCase());
                setKicker(item.kicker.toUpperCase());
                if (TEMPLATES.some((t) => t.id === item.template)) {
                  setTemplate(item.template as ThumbTemplate);
                }
                if (/^#[0-9a-fA-F]{6}$/.test(item.accentColor)) {
                  setAccentColor(item.accentColor);
                }
              }}
              className="text-left p-4 bg-white border border-slate-200/90 rounded-xl hover:border-blue-500 hover:shadow-xs transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-slate-500">{item.kicker}</span>
                <span
                  className="w-4 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: /^#[0-9a-fA-F]{6}$/.test(item.accentColor) ? item.accentColor : '#2563EB',
                  }}
                />
              </div>
              <p className="text-base font-bold text-slate-900 mt-1.5 group-hover:text-blue-700 transition-colors">
                {item.headline}
              </p>
              <span className="text-xs font-medium text-blue-600 mt-2 inline-block">Apply concept</span>
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Darkroom Canvas Stage */}
        <section className="xl:col-span-8 screening-stage rounded-2xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.55)] ring-1 ring-white/[0.06] space-y-4">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-white">
              {activePreset.platform} {activePreset.format} · {activePreset.ratioLabel}
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              {activePreset.width} × {activePreset.height} PNG
            </span>
          </div>
          <div className="flex items-center justify-center py-2">
            <canvas
              ref={canvasRef}
              width={activePreset.width}
              height={activePreset.height}
              className={`h-auto rounded-xl bg-slate-950 block shadow-[0_24px_50px_-14px_rgba(0,0,0,0.7)] ring-1 ring-white/10 ${
                isPortraitStage
                  ? activePreset.ratioLabel === '9:16'
                    ? 'w-full max-w-[330px]'
                    : 'w-full max-w-[400px]'
                  : isSquareStage
                    ? 'w-full max-w-[480px]'
                    : 'w-full'
              }`}
            />
          </div>
        </section>

        {/* Controls Panel */}
        <section className="xl:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {reels.length > 0 && (
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Source reel frame</span>
              <select
                value={selectedReel?.id || ''}
                onChange={(e) => setSelectedReelId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              >
                {reels.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleUploadImage}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload custom background photo
            </button>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-800 mb-2">Layout</span>
            <div className="grid grid-cols-2 gap-2.5">
              {TEMPLATES.map((t) => {
                const selected = template === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTemplate(t.id)}
                    className={`p-2.5 rounded-xl border transition-all text-left cursor-pointer space-y-2 ${
                      selected
                        ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div
                      className="w-full h-9 rounded-md bg-slate-900 overflow-hidden relative flex items-center p-1.5"
                      aria-hidden="true"
                    >
                      {t.id === 'split_impact' && (
                        <>
                          <span className="w-1/2 flex flex-col gap-1">
                            <span className="h-1 w-4 rounded-full bg-blue-500" />
                            <span className="h-1.5 w-8 rounded-full bg-white/90" />
                          </span>
                          <span className="w-1/2 h-full bg-slate-600/80 rounded-sm ml-1" />
                        </>
                      )}
                      {t.id === 'editorial_dark' && (
                        <span className="mt-auto flex flex-col gap-1 w-full">
                          <span className="h-1 w-4 rounded-full bg-blue-500" />
                          <span className="h-1.5 w-12 rounded-full bg-white/90" />
                        </span>
                      )}
                      {t.id === 'bold_center' && (
                        <span className="mx-auto flex flex-col items-center gap-1">
                          <span className="h-1 w-4 rounded-full bg-blue-500" />
                          <span className="h-1.5 w-11 rounded-full bg-white/90" />
                        </span>
                      )}
                      {t.id === 'spotlight_left' && (
                        <span className="flex flex-col gap-1">
                          <span className="h-1 w-4 rounded-full bg-blue-500" />
                          <span className="h-1.5 w-9 rounded-full bg-white/90" />
                          <span className="h-1 w-7 rounded-full bg-white/50" />
                        </span>
                      )}
                    </div>
                    <span
                      className={`block text-xs font-semibold ${
                        selected ? 'text-blue-700' : 'text-slate-800'
                      }`}
                    >
                      {t.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-600">Headline text</span>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value.slice(0, 60))}
              className="mt-1 w-full px-3 py-2 text-sm font-semibold border border-slate-200 rounded-lg bg-white text-slate-900"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600">Kicker badge</span>
            <input
              type="text"
              value={kicker}
              onChange={(e) => setKicker(e.target.value.slice(0, 28))}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600">Headline font</span>
            <select
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
            >
              {CAPTION_FONT_OPTIONS.map((f) => (
                <option key={f.label} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <div>
            <span className="block text-xs font-medium text-slate-600 mb-2">Accent color</span>
            <div className="flex items-center gap-2">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Accent ${hex}`}
                  onClick={() => setAccentColor(hex)}
                  className={`w-7 h-7 rounded-full border cursor-pointer ${
                    accentColor === hex ? 'border-slate-900 ring-2 ring-blue-200' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <label className="block">
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>Brightness</span>
                <span className="font-mono tabular-nums">{brightness}%</span>
              </div>
              <input
                type="range"
                min={60}
                max={135}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>Contrast</span>
                <span className="font-mono tabular-nums">{contrast}%</span>
              </div>
              <input
                type="range"
                min={80}
                max={150}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>Edge vignette</span>
                <span className="font-mono tabular-nums">{vignette}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={90}
                value={vignette}
                onChange={(e) => setVignette(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
          </div>
        </section>
      </div>
    </div>
  );
}
