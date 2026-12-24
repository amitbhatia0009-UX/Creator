import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Film,
  Loader2,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { CAPTION_FONT_OPTIONS, type ReelRecord } from '../types';
import { downloadBlobFile } from '../lib/download';
import {
  buildFallbackCandidateFrames,
  exportCanvasAsFormat,
  extractCandidateFramesFromVideo,
  loadCanvasImage,
  resolveCanvasSafeImageUrl,
  THUMBNAIL_FORMAT_OPTIONS,
  type ExtractedTimelineFrame,
  type ThumbnailExportFormat,
} from '../lib/thumbnailExport';

type ThumbTemplate = 'split_impact' | 'editorial_dark' | 'bold_center' | 'spotlight_left';

type ThumbPlatformId =
  | 'youtube'
  | 'facebook'
  | 'instagram'
  | 'mojo'
  | 'tiktok'
  | 'snapchat'
  | 'linkedin';

interface ThumbPlatformPreset {
  id: ThumbPlatformId;
  platform: string;
  format: string;
  ratioLabel: string;
  width: number;
  height: number;
  safeBottomPct?: number;
  accentDot: string;
}

interface ConceptSuggestion {
  headline: string;
  kicker: string;
  template: string;
  accentColor: string;
}

interface RenderStyleOpts {
  template: ThumbTemplate;
  headline: string;
  kicker: string;
  fontFamily: string;
  accentColor: string;
  brightness: number;
  contrast: number;
  vignette: number;
}

interface ThumbnailStudioViewProps {
  reels: ReelRecord[];
  activeReelId: string;
}

const PLATFORM_PRESETS: ThumbPlatformPreset[] = [
  {
    id: 'youtube',
    platform: 'YouTube',
    format: 'Thumbnail',
    ratioLabel: '16:9',
    width: 1280,
    height: 720,
    accentDot: '#FF0000',
  },
  {
    id: 'facebook',
    platform: 'Facebook',
    format: 'Video cover',
    ratioLabel: '1.91:1',
    width: 1200,
    height: 630,
    accentDot: '#1877F2',
  },
  {
    id: 'instagram',
    platform: 'Instagram',
    format: 'Reels cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.2,
    accentDot: '#E1306C',
  },
  {
    id: 'mojo',
    platform: 'Mojo',
    format: 'Story cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.18,
    accentDot: '#7C3AED',
  },
  {
    id: 'tiktok',
    platform: 'TikTok',
    format: 'Cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.22,
    accentDot: '#0F172A',
  },
  {
    id: 'snapchat',
    platform: 'Snapchat',
    format: 'Spotlight cover',
    ratioLabel: '9:16',
    width: 1080,
    height: 1920,
    safeBottomPct: 0.2,
    accentDot: '#EAB308',
  },
  {
    id: 'linkedin',
    platform: 'LinkedIn',
    format: 'Video cover',
    ratioLabel: '1.91:1',
    width: 1200,
    height: 627,
    accentDot: '#0A66C2',
  },
];

const TEMPLATES: Array<{ id: ThumbTemplate; label: string }> = [
  { id: 'split_impact', label: 'Split impact' },
  { id: 'editorial_dark', label: 'Editorial dark' },
  { id: 'bold_center', label: 'Bold center' },
  { id: 'spotlight_left', label: 'Spotlight left' },
];

const ACCENT_SWATCHES = ['#2563EB', '#EF4444', '#F59E0B', '#10B981', '#FFFFFF', '#0F172A'];

function renderThumbnailToCanvas(
  canvas: HTMLCanvasElement,
  preset: ThumbPlatformPreset,
  img: HTMLImageElement | null,
  opts: RenderStyleOpts
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = preset.width;
  const H = preset.height;
  canvas.width = W;
  canvas.height = H;

  const aspect = W / H;
  const isPortrait = aspect < 0.9;
  const isSquare = aspect >= 0.9 && aspect <= 1.15;
  const isLandscape = aspect > 1.15;
  const minSide = Math.min(W, H);
  const padX = Math.round(W * (isLandscape ? 0.06 : 0.08));
  const safeBottomOffset = H * (preset.safeBottomPct ?? 0.08);
  const isSplit = opts.template === 'split_impact';

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0B1120';
  ctx.fillRect(0, 0, W, H);

  if (img && img.naturalWidth > 0) {
    ctx.save();
    ctx.filter = `brightness(${opts.brightness}%) contrast(${opts.contrast}%)`;
    if (isSplit && isLandscape) {
      const targetW = W * 0.56;
      const targetX = W * 0.44;
      const scale = Math.max(targetW / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, targetX + (targetW - dw) / 2, (H - dh) / 2, dw, dh);
    } else if (isSplit && !isLandscape) {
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

  // Template scrims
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
  } else if (opts.template === 'editorial_dark') {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(11,17,32,0.22)');
    grad.addColorStop(0.5, 'rgba(11,17,32,0.52)');
    grad.addColorStop(1, 'rgba(11,17,32,0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else if (opts.template === 'spotlight_left') {
    const grad = isLandscape
      ? ctx.createLinearGradient(0, 0, W * 0.85, 0)
      : ctx.createLinearGradient(0, H * 0.15, 0, H);
    grad.addColorStop(0, 'rgba(11,17,32,0.9)');
    grad.addColorStop(0.58, 'rgba(11,17,32,0.62)');
    grad.addColorStop(1, isLandscape ? 'rgba(11,17,32,0.1)' : 'rgba(11,17,32,0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = `rgba(11,17,32,${0.3 + opts.vignette / 220})`;
    ctx.fillRect(0, 0, W, H);
  }

  // Vignette
  const vGrad = ctx.createRadialGradient(
    W / 2,
    H / 2,
    minSide * 0.28,
    W / 2,
    H / 2,
    Math.max(W, H) * 0.72
  );
  vGrad.addColorStop(0, 'rgba(0,0,0,0)');
  vGrad.addColorStop(1, `rgba(0,0,0,${opts.vignette / 100})`);
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, W, H);

  // Typography
  const isCentered = opts.template === 'bold_center' || (isSplit && !isLandscape);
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
      ? minSide * (opts.template === 'bold_center' ? 0.17 : 0.15)
      : isSquare
        ? minSide * 0.115
        : minSide * 0.125
  );
  const lineHeight = fontSize * 1.07;

  const words = (opts.headline.trim() || 'VIDEO TITLE').split(/\s+/);
  ctx.font = `800 ${fontSize}px ${opts.fontFamily}`;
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
  const safeKicker = opts.kicker.trim().toUpperCase();
  const blockH = (safeKicker ? kickerH + kickerGap : 0) + totalTextH;

  let blockTopY: number;
  if (opts.template === 'bold_center') {
    blockTopY = (H - blockH) / 2 - (preset.safeBottomPct ? H * 0.04 : 0);
  } else if (isSplit && !isLandscape) {
    blockTopY = H * (isPortrait ? 0.58 : 0.6) + Math.max(0, (H - safeBottomOffset - H * 0.58 - blockH) / 2);
  } else if (opts.template === 'editorial_dark' || (!isLandscape && opts.template === 'spotlight_left')) {
    blockTopY = H - safeBottomOffset - blockH - Math.round(minSide * 0.05);
  } else {
    blockTopY = (H - blockH) / 2;
  }

  if (safeKicker) {
    const kickerFontPx = Math.round(minSide * 0.032);
    ctx.font = `700 ${kickerFontPx}px "Plus Jakarta Sans", sans-serif`;
    const kw = ctx.measureText(safeKicker).width + kickerH * 1.1;
    const kx = isCentered ? textX - kw / 2 : textX;
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.roundRect(kx, blockTopY, kw, kickerH, Math.max(6, Math.round(kickerH * 0.16)));
    ctx.fill();
    ctx.fillStyle = opts.accentColor === '#FFFFFF' ? '#0F172A' : '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(safeKicker, kx + kw / 2, blockTopY + kickerH / 2 + 1);
  }

  const textStartY = blockTopY + (safeKicker ? kickerH + kickerGap : 0) + lineHeight / 2;
  ctx.font = `800 ${fontSize}px ${opts.fontFamily}`;
  ctx.textAlign = textAlign;
  ctx.textBaseline = 'middle';
  clampedLines.forEach((l, i) => {
    const ly = textStartY + i * lineHeight;
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fillText(l, textX + 4, ly + 6);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(l, textX, ly);
  });

  const barH = Math.max(10, Math.round(H * 0.012));
  ctx.fillStyle = opts.accentColor;
  ctx.fillRect(0, H - barH, W, barH);
}

interface PackCardProps {
  preset: ThumbPlatformPreset;
  imageEl: HTMLImageElement | null;
  styleOpts: RenderStyleOpts;
  selected: boolean;
  exportFormat: ThumbnailExportFormat;
  busy: boolean;
  onSelect: () => void;
  onDownload: (preset: ThumbPlatformPreset, canvas: HTMLCanvasElement) => void;
}

function PlatformPackCard({
  preset,
  imageEl,
  styleOpts,
  selected,
  exportFormat,
  busy,
  onSelect,
  onDownload,
}: PackCardProps) {
  const cardCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!cardCanvasRef.current) return;
    renderThumbnailToCanvas(cardCanvasRef.current, preset, imageEl, styleOpts);
  }, [preset, imageEl, styleOpts]);

  const isPortrait = preset.height > preset.width;
  const fmtMeta = THUMBNAIL_FORMAT_OPTIONS.find((f) => f.id === exportFormat) ?? THUMBNAIL_FORMAT_OPTIONS[0];

  return (
    <div
      className={`rounded-xl border bg-white overflow-hidden flex flex-col transition-all ${
        selected ? 'border-blue-600 ring-2 ring-blue-500/20 shadow-xs' : 'border-slate-200/90 hover:border-slate-300'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="w-full bg-slate-950 p-3 flex items-center justify-center aspect-[4/3] cursor-pointer"
        title={`Edit ${preset.platform} thumbnail on main stage`}
      >
        <canvas
          ref={cardCanvasRef}
          width={preset.width}
          height={preset.height}
          className={`rounded-md shadow-md ${isPortrait ? 'h-full w-auto max-w-full' : 'w-full h-auto max-h-full'}`}
        />
      </button>
      <div className="p-3 space-y-2 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
              style={{ backgroundColor: preset.accentDot }}
            />
            <span className="text-xs font-semibold text-slate-900 truncate">{preset.platform}</span>
          </div>
          <span className="text-[10.5px] font-mono tabular-nums text-slate-400 shrink-0">
            {preset.ratioLabel}
          </span>
        </div>
        <p className="text-[10.5px] text-slate-500 truncate">
          {preset.format} · {preset.width} × {preset.height}
        </p>
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={onSelect}
            className={`flex-1 py-1.5 px-2 text-[11px] font-semibold rounded-md border cursor-pointer transition-colors ${
              selected
                ? 'bg-blue-50 border-blue-200 text-blue-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {selected ? 'Editing' : 'Edit'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (cardCanvasRef.current) onDownload(preset, cardCanvasRef.current);
            }}
            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-semibold rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white cursor-pointer transition-colors"
          >
            <Download className="w-3 h-3" />
            {fmtMeta.label}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ThumbnailStudioView({ reels, activeReelId }: ThumbnailStudioViewProps) {
  const [selectedReelId, setSelectedReelId] = useState(activeReelId || reels[0]?.id || '');
  const selectedReel = useMemo(
    () => reels.find((r) => r.id === selectedReelId) ?? reels[0] ?? null,
    [reels, selectedReelId]
  );

  const [platformId, setPlatformId] = useState<ThumbPlatformId>('youtube');
  const activePreset = useMemo(
    () => PLATFORM_PRESETS.find((p) => p.id === platformId) ?? PLATFORM_PRESETS[0],
    [platformId]
  );

  const [exportFormat, setExportFormat] = useState<ThumbnailExportFormat>('png');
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
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [candidateFrames, setCandidateFrames] = useState<ExtractedTimelineFrame[]>([]);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [bestFrameId, setBestFrameId] = useState<string | null>(null);
  const [isAnalyzingFrames, setIsAnalyzingFrames] = useState(false);

  const [suggestions, setSuggestions] = useState<ConceptSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const [error, setError] = useState('');
  const [loadedBgImage, setLoadedBgImage] = useState<HTMLImageElement | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const videoFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedReel) return;
    setHeadline(selectedReel.title.split(' ').slice(0, 4).join(' ').toUpperCase());
    setCustomImageUrl(null);
    setCandidateFrames([]);
    setSelectedFrameId(null);
    setBestFrameId(null);
    setExportNotice('');
    setError('');
  }, [selectedReel?.id]);

  const activeFrame = useMemo(
    () => (selectedFrameId ? candidateFrames.find((f) => f.id === selectedFrameId) ?? null : null),
    [candidateFrames, selectedFrameId]
  );

  const bgUrl =
    customImageUrl ||
    activeFrame?.dataUrl ||
    activeFrame?.imageUrl ||
    selectedReel?.thumbnailUrl ||
    '';

  const styleOpts = useMemo<RenderStyleOpts>(
    () => ({
      template,
      headline,
      kicker,
      fontFamily,
      accentColor,
      brightness,
      contrast,
      vignette,
    }),
    [template, headline, kicker, fontFamily, accentColor, brightness, contrast, vignette]
  );

  // Load safe (proxy-backed if external) image once for main stage & all 7 platform pack cards
  useEffect(() => {
    let cancelled = false;
    if (!bgUrl) {
      setLoadedBgImage(null);
      return;
    }
    void loadCanvasImage(bgUrl).then((img) => {
      if (!cancelled) setLoadedBgImage(img);
    });
    return () => {
      cancelled = true;
    };
  }, [bgUrl]);

  // Render active platform on main stage canvas
  useEffect(() => {
    if (!canvasRef.current) return;
    renderThumbnailToCanvas(canvasRef.current, activePreset, loadedBgImage, styleOpts);
  }, [activePreset, loadedBgImage, styleOpts]);

  const handleAutoSelectBestFrame = async (videoOverrideUrl?: string) => {
    if (!selectedReel) return;
    setIsAnalyzingFrames(true);
    setError('');
    setExportNotice('');
    try {
      const videoSource = videoOverrideUrl || uploadedVideoUrl || selectedReel.localVideoUrl || '';
      let frames: ExtractedTimelineFrame[] = [];

      if (videoSource) {
        frames = await extractCandidateFramesFromVideo(
          videoSource,
          selectedReel.startSec || 0,
          selectedReel.durationSec || 30,
          selectedReel,
          6
        );
      }

      if (frames.length === 0) {
        frames = buildFallbackCandidateFrames(selectedReel);
      }

      if (frames.length === 0 && bgUrl) {
        frames = [
          {
            id: 'current_cover',
            timeSec: selectedReel.startSec || 0,
            label: 'Cover',
            captionText: '',
            dataUrl: bgUrl.startsWith('data:') ? bgUrl : '',
            imageUrl: bgUrl.startsWith('http') ? bgUrl : undefined,
          },
        ];
      }

      if (frames.length === 0) {
        throw new Error('Upload a video file or attach source footage to scan timeline frames.');
      }

      setCandidateFrames(frames);

      const res = await fetch('/api/ai/select-best-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: selectedReel.title,
          hook: selectedReel.hook,
          description: selectedReel.description,
          frames: frames.map((f) => ({
            id: f.id,
            timeSec: f.timeSec,
            captionText: f.captionText,
            dataUrl: f.dataUrl || undefined,
            imageUrl: f.imageUrl || undefined,
          })),
        }),
      });

      const data = (await res.json()) as {
        bestFrameId?: string;
        ranked?: Array<{ id: string; score: number; reason: string }>;
        creative?: ConceptSuggestion;
        error?: string;
      };

      if (!res.ok || !data.bestFrameId) {
        throw new Error(data.error || 'AI frame selection failed.');
      }

      const scoreMap = new Map((data.ranked || []).map((r) => [r.id, r]));
      const enriched = frames
        .map((f) => ({
          ...f,
          score: scoreMap.get(f.id)?.score,
          reason: scoreMap.get(f.id)?.reason,
        }))
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

      setCandidateFrames(enriched);
      setBestFrameId(data.bestFrameId);
      setSelectedFrameId(data.bestFrameId);
      setCustomImageUrl(null);

      if (data.creative) {
        setHeadline(data.creative.headline.toUpperCase());
        setKicker(data.creative.kicker.toUpperCase());
        if (TEMPLATES.some((t) => t.id === data.creative?.template)) {
          setTemplate(data.creative.template as ThumbTemplate);
        }
        if (/^#[0-9a-fA-F]{6}$/.test(data.creative.accentColor)) {
          setAccentColor(data.creative.accentColor);
        }
      }

      const winner = enriched.find((f) => f.id === data.bestFrameId);
      setExportNotice(
        `AI picked the best frame (${winner?.label || 'Frame'}${winner?.score ? ` · ${winner.score}/100` : ''}) and generated all 7 platform thumbnails.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto thumbnail generation failed.');
    } finally {
      setIsAnalyzingFrames(false);
    }
  };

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
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomImageUrl(url);
    setSelectedFrameId(null);
  };

  const handleUploadVideoToScan = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedVideoUrl(url);
    void handleAutoSelectBestFrame(url);
  };

  const handleDownloadFromCanvas = async (preset: ThumbPlatformPreset, targetCanvas: HTMLCanvasElement) => {
    setIsExporting(true);
    setError('');
    setExportNotice('');
    try {
      const { blob, ext } = await exportCanvasAsFormat(targetCanvas, exportFormat, `${preset.platform} ${headline}`);
      const slug = (headline || 'thumbnail').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
      const filename = `${slug}-${preset.id}-${preset.width}x${preset.height}.${ext}`;
      downloadBlobFile(blob, filename);
      setExportNotice(`Prepared ${preset.platform} thumbnail as ${ext.toUpperCase()} (${preset.width} × ${preset.height}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not export ${exportFormat.toUpperCase()}.`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadAllSeven = async () => {
    setIsExporting(true);
    setError('');
    setExportNotice('');
    try {
      const slug = (headline || 'thumbnail').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28);
      const offscreen = document.createElement('canvas');
      for (const preset of PLATFORM_PRESETS) {
        renderThumbnailToCanvas(offscreen, preset, loadedBgImage, styleOpts);
        const { blob, ext } = await exportCanvasAsFormat(offscreen, exportFormat, `${preset.platform} ${headline}`);
        downloadBlobFile(blob, `${slug}-${preset.id}-${preset.width}x${preset.height}.${ext}`);
      }
      setExportNotice(`All 7 platform thumbnails prepared in ${exportFormat.toUpperCase()} in the download tray.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch thumbnail export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const activeFormatMeta = THUMBNAIL_FORMAT_OPTIONS.find((f) => f.id === exportFormat) ?? THUMBNAIL_FORMAT_OPTIONS[0];
  const isPortraitStage = activePreset.height > activePreset.width;
  const isSquareStage = activePreset.height === activePreset.width;

  return (
    <div className="space-y-6">
      <input
        ref={videoFileRef}
        type="file"
        accept="video/*,.mp4,.webm,.mov"
        onChange={handleUploadVideoToScan}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            AI Auto Thumbnails
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Automatically pick the most engaging frame from your video timeline and export for all 7 platforms in PNG, JPEG, GIF, WebP, or EPS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isAnalyzingFrames || !selectedReel}
            onClick={() => void handleAutoSelectBestFrame()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer shadow-xs transition-colors"
          >
            {isAnalyzingFrames ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {isAnalyzingFrames ? 'Analyzing frames...' : 'AI pick best frame'}
          </button>

          <button
            type="button"
            disabled={isSuggesting || !selectedReel}
            onClick={handleSuggestCopy}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200/90 rounded-lg hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Sparkles className="w-4 h-4 text-blue-600" />
            {isSuggesting ? 'Drafting...' : 'Headline ideas'}
          </button>

          <div className="flex items-center gap-1.5 bg-white border border-slate-200/90 rounded-lg p-1">
            <label htmlFor="thumb-export-format" className="sr-only">Download format</label>
            <select
              id="thumb-export-format"
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as ThumbnailExportFormat)}
              className="px-2 py-1 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-md cursor-pointer focus:outline-none"
            >
              {THUMBNAIL_FORMAT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} (.{f.ext})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                if (canvasRef.current) void handleDownloadFromCanvas(activePreset, canvasRef.current);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors"
            >
              {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Download {activeFormatMeta.label}
            </button>
          </div>
        </div>
      </div>

      {/* Platform Selector Strip (All 7 Platforms) */}
      <div className="flex flex-wrap items-center gap-2">
        {PLATFORM_PRESETS.map((preset) => {
          const selected = preset.id === platformId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setPlatformId(preset.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap border ${
                selected
                  ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50 font-medium'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0 border border-black/15"
                style={{ backgroundColor: preset.accentDot }}
              />
              <span>{preset.platform}</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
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
      {!error && exportNotice && <p className="text-sm text-emerald-700 font-medium">{exportNotice}</p>}

      {/* AI Scanned Timeline Candidate Frames Strip */}
      {candidateFrames.length > 0 && (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">AI-scored timeline frames</h2>
              <p className="text-xs text-slate-500">
                Ranked for facial clarity, contrast, and scroll-stopping curiosity. Click any frame to use it.
              </p>
            </div>
            <button
              type="button"
              onClick={() => videoFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" />
              Scan another video
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {candidateFrames.map((frame) => {
              const isSelected = selectedFrameId === frame.id;
              const isWinner = bestFrameId === frame.id;
              const previewSrc = frame.dataUrl || resolveCanvasSafeImageUrl(frame.imageUrl || '');
              return (
                <button
                  key={frame.id}
                  type="button"
                  onClick={() => {
                    setSelectedFrameId(frame.id);
                    setCustomImageUrl(null);
                  }}
                  className={`rounded-xl border overflow-hidden text-left transition-all cursor-pointer flex flex-col ${
                    isSelected
                      ? 'border-blue-600 ring-2 ring-blue-500/25 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="relative aspect-video bg-slate-900 overflow-hidden">
                    {previewSrc && (
                      <img src={previewSrc} alt={`Frame at ${frame.label}`} className="w-full h-full object-cover" />
                    )}
                    {isWinner && (
                      <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-[9.5px] font-bold text-white shadow-xs">
                        <Check className="w-2.5 h-2.5" />
                        Best pick
                      </span>
                    )}
                    {typeof frame.score === 'number' && (
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 font-mono text-[10px] font-bold text-white">
                        {frame.score}/100
                      </span>
                    )}
                  </div>
                  <div className="p-2 space-y-0.5">
                    <span className="text-[11px] font-semibold font-mono text-slate-800">{frame.label}</span>
                    {frame.reason && (
                      <p className="text-[10px] text-slate-500 line-clamp-2 leading-snug">{frame.reason}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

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

      {/* Main Stage + Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 screening-stage rounded-2xl p-5 sm:p-6 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.55)] ring-1 ring-white/[0.06] space-y-4">
          <div className="flex flex-wrap items-center justify-between text-xs gap-2">
            <span className="font-semibold text-white">
              {activePreset.platform} {activePreset.format} · {activePreset.ratioLabel}
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              {activePreset.width} × {activePreset.height} · {activeFormatMeta.label} ({activeFormatMeta.note})
            </span>
          </div>
          <div className="flex items-center justify-center py-2">
            <canvas
              ref={canvasRef}
              width={activePreset.width}
              height={activePreset.height}
              className={`h-auto rounded-xl bg-slate-950 block shadow-[0_24px_50px_-14px_rgba(0,0,0,0.7)] ring-1 ring-white/10 ${
                isPortraitStage
                  ? 'w-full max-w-[330px]'
                  : isSquareStage
                    ? 'w-full max-w-[480px]'
                    : 'w-full'
              }`}
            />
          </div>
        </section>

        <section className="xl:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          {reels.length > 0 && (
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Source reel</span>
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

          <div className="grid grid-cols-1 gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleUploadImage}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => videoFileRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" />
              Upload video to AI-scan frames
            </button>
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
                    <span className={`block text-xs font-semibold ${selected ? 'text-blue-700' : 'text-slate-800'}`}>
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
              style={{ fontFamily }}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 cursor-pointer"
            >
              {CAPTION_FONT_OPTIONS.map((f) => (
                <option key={f.label} value={f.value} style={{ fontFamily: f.value }}>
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

      {/* Generated 7-Platform Thumbnail Pack Grid */}
      <section className="space-y-4 pt-2 border-t border-slate-200/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              All 7 platform thumbnails
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live previews tailored for YouTube, Facebook, Instagram, Mojo, TikTok, Snapchat, and LinkedIn. Export format: <strong className="text-slate-800">{activeFormatMeta.label} (.{activeFormatMeta.ext})</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200/80">
              {THUMBNAIL_FORMAT_OPTIONS.map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setExportFormat(fmt.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    exportFormat === fmt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleDownloadAllSeven()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export all 7 ({activeFormatMeta.label})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3.5">
          {PLATFORM_PRESETS.map((preset) => (
            <PlatformPackCard
              key={preset.id}
              preset={preset}
              imageEl={loadedBgImage}
              styleOpts={styleOpts}
              selected={preset.id === platformId}
              exportFormat={exportFormat}
              busy={isExporting}
              onSelect={() => setPlatformId(preset.id)}
              onDownload={(p, c) => void handleDownloadFromCanvas(p, c)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
