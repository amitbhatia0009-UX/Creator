import React, { useMemo, useRef, useState } from 'react';
import {
  Captions,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Film,
  GripHorizontal,
  Image as ImageIcon,
  Layers,
  Minus,
  Move,
  Music2,
  PanelBottom,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Scissors,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CaptionSegment } from '../types';
import { SFX_CATEGORY_META, type SfxCue } from '../lib/audioSfx';
import type { BrollClip } from '../lib/brollStore';
import {
  isAudioFile,
  isImageFile,
  isVideoFile,
  SCENE_COLOR_SWATCHES,
  type TimelineAudioClip,
  type TimelineVideoClip,
} from '../lib/timelineClipsStore';
import { formatTimecode } from '../lib/validation';

export interface TimelineSfxOption {
  id: string;
  name: string;
  category: SfxCue['category'] | 'custom';
  isCustom?: boolean;
  durationLabel?: string;
}

interface StudioTimelineProps {
  startSec: number;
  durationSec: number;
  currentTimeSec: number;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  showCaptions?: boolean;
  onToggleCaptions?: () => void;
  captions: CaptionSegment[];
  sfxCues: SfxCue[];
  sfxEnabled: boolean;
  brollClips?: BrollClip[];
  videoClips?: TimelineVideoClip[];
  audioClips?: TimelineAudioClip[];
  selectedCueId?: string | null;
  selectedVideoClipId?: string | null;
  selectedAudioClipId?: string | null;
  selectedCaptionIdx?: number | null;
  sfxOptions?: TimelineSfxOption[];
  onSeek: (sec: number) => void;
  onSelectCue?: (cueId: string | null) => void;
  onSelectVideoClip?: (clipId: string | null) => void;
  onSelectAudioClip?: (clipId: string | null) => void;
  onSelectCaption?: (idx: number | null) => void;
  onUpdateCaption?: (idx: number, patch: Partial<CaptionSegment>) => void;
  onDeleteCaption?: (idx: number) => void;
  onAddCaption?: () => void;
  onAddMediaFiles?: (files: FileList | File[], atSec?: number) => void;
  onAddBlankScene?: (atSec?: number) => void;
  onOpenStockMedia?: () => void;
  onUpdateVideoClip?: (clipId: string, patch: Partial<TimelineVideoClip>) => void;
  onDeleteVideoClip?: (clipId: string) => void;
  onDuplicateVideoClip?: (clipId: string) => void;
  onReorderVideoClip?: (clipId: string, direction: -1 | 1) => void;
  onSplitAtPlayhead?: () => void;
  onUpdateAudioClip?: (clipId: string, patch: Partial<TimelineAudioClip>) => void;
  onDeleteAudioClip?: (clipId: string) => void;
  onAuditionCue?: (cue: SfxCue) => void;
  onChangeCueSfx?: (cueId: string, nextSfxId: string) => void;
  onNudgeCue?: (cueId: string, deltaSec: number) => void;
  onToggleMuteCue?: (cueId: string) => void;
  onDeleteCue?: (cueId: string) => void;
  onToggleAllSfx?: () => void;
  isHidden?: boolean;
  onToggleHide?: () => void;
  heightScale?: number;
  onChangeHeightScale?: (nextScale: number) => void;
  isFloating?: boolean;
  onToggleFloat?: () => void;
  onDragBarPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  onDragBarPointerMove?: (e: React.PointerEvent<HTMLElement>) => void;
  onDragBarPointerUp?: (e: React.PointerEvent<HTMLElement>) => void;
}

const PIN_COLOR: Record<SfxCue['category'], string> = {
  riser: 'bg-amber-500 border-amber-700',
  whoosh: 'bg-blue-500 border-blue-700',
  pop: 'bg-emerald-500 border-emerald-700',
};

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export function StudioTimeline({
  startSec,
  durationSec,
  currentTimeSec,
  isPlaying = false,
  onTogglePlay,
  showCaptions = true,
  onToggleCaptions,
  captions,
  sfxCues,
  sfxEnabled,
  brollClips = [],
  videoClips = [],
  audioClips = [],
  selectedCueId = null,
  selectedVideoClipId = null,
  selectedAudioClipId = null,
  selectedCaptionIdx = null,
  sfxOptions = [],
  onSeek,
  onSelectCue,
  onSelectVideoClip,
  onSelectAudioClip,
  onSelectCaption,
  onUpdateCaption,
  onDeleteCaption,
  onAddCaption,
  onAddMediaFiles,
  onAddBlankScene,
  onOpenStockMedia,
  onUpdateVideoClip,
  onDeleteVideoClip,
  onDuplicateVideoClip,
  onReorderVideoClip,
  onSplitAtPlayhead,
  onUpdateAudioClip,
  onDeleteAudioClip,
  onAuditionCue,
  onChangeCueSfx,
  onNudgeCue,
  onToggleMuteCue,
  onDeleteCue,
  onToggleAllSfx,
  isHidden = false,
  onToggleHide,
  heightScale = 1,
  onChangeHeightScale,
  isFloating = false,
  onToggleFloat,
  onDragBarPointerDown,
  onDragBarPointerMove,
  onDragBarPointerUp,
}: StudioTimelineProps) {
  const [zoom, setZoom] = useState(1);
  const [showAddMenu, setShowAddMenu] = useState<'toolbar' | 'track' | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputVideoRef = useRef<HTMLInputElement | null>(null);
  const fileInputAudioRef = useRef<HTMLInputElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const trackContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ y: number; scale: number } | null>(null);
  const trimDragRef = useRef<{
    type: 'video' | 'audio';
    clipId: string;
    edge: 'left' | 'right';
    startX: number;
    containerWidth: number;
    origStart: number;
    origDur: number;
    origTrimIn: number;
  } | null>(null);

  const maxClipEnd = useMemo(() => {
    const vEnd = videoClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    const aEnd = audioClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    return Math.max(durationSec || 30, vEnd, aEnd);
  }, [durationSec, videoClips, audioClips]);

  const safeDur = Math.max(1, maxClipEnd);
  const clampedScale = Math.max(0.75, Math.min(2.6, Number(heightScale) || 1));
  const playheadPct = Math.max(0, Math.min(100, (currentTimeSec / safeDur) * 100));

  const videoTrackPx = Math.round(42 * clampedScale);
  const brollTrackPx = Math.round(24 * clampedScale);
  const captionTrackPx = Math.round(24 * clampedScale);
  const audioTrackPx = Math.round(34 * clampedScale);
  const sfxTrackPx = Math.round(26 * clampedScale);

  const selectedCue = useMemo(
    () => (selectedCueId ? sfxCues.find((c) => c.id === selectedCueId) ?? null : null),
    [selectedCueId, sfxCues]
  );

  const selectedVideoClip = useMemo(
    () => (selectedVideoClipId ? videoClips.find((c) => c.id === selectedVideoClipId) ?? null : null),
    [selectedVideoClipId, videoClips]
  );

  const selectedAudioClip = useMemo(
    () => (selectedAudioClipId ? audioClips.find((c) => c.id === selectedAudioClipId) ?? null : null),
    [selectedAudioClipId, audioClips]
  );

  const selectedCaption = useMemo(() => {
    if (selectedCaptionIdx === null || selectedCaptionIdx === undefined) return null;
    if (selectedCaptionIdx < 0 || selectedCaptionIdx >= captions.length) return null;
    return { idx: selectedCaptionIdx, seg: captions[selectedCaptionIdx] };
  }, [selectedCaptionIdx, captions]);

  const ticks = useMemo(() => {
    const count = Math.min(12, Math.max(4, Math.round((safeDur <= 25 ? 5 : 6) * zoom)));
    const out: number[] = [];
    for (let i = 0; i <= count; i += 1) {
      out.push(Number(((safeDur * i) / count).toFixed(1)));
    }
    return out;
  }, [safeDur, zoom]);

  const groupedOptions = useMemo(() => {
    const riser = sfxOptions.filter((o) => !o.isCustom && o.category === 'riser');
    const whoosh = sfxOptions.filter((o) => !o.isCustom && o.category === 'whoosh');
    const pop = sfxOptions.filter((o) => !o.isCustom && o.category === 'pop');
    const custom = sfxOptions.filter((o) => o.isCustom);
    const other = sfxOptions.filter(
      (o) => !o.isCustom && o.category !== 'riser' && o.category !== 'whoosh' && o.category !== 'pop'
    );
    return { riser, whoosh, pop, custom, other };
  }, [sfxOptions]);

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onChangeHeightScale) return;
    e.preventDefault();
    dragStartRef.current = { y: e.clientY, scale: clampedScale };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !onChangeHeightScale) return;
    const deltaY = e.clientY - dragStartRef.current.y;
    const next = Math.max(0.75, Math.min(2.6, dragStartRef.current.scale + deltaY / 90));
    onChangeHeightScale(Number(next.toFixed(2)));
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleTrimStart = (
    e: React.PointerEvent<HTMLElement>,
    type: 'video' | 'audio',
    clip: TimelineVideoClip | TimelineAudioClip,
    edge: 'left' | 'right'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const width = trackContainerRef.current?.getBoundingClientRect().width || 600;
    trimDragRef.current = {
      type,
      clipId: clip.id,
      edge,
      startX: e.clientX,
      containerWidth: width,
      origStart: clip.startSec,
      origDur: clip.durationSec,
      origTrimIn: clip.trimInSec || 0,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleTrimMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = trimDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const deltaPx = e.clientX - drag.startX;
    const deltaSec = (deltaPx / Math.max(1, drag.containerWidth)) * safeDur;
    const minDur = 0.5;
    if (drag.edge === 'right') {
      const nextDur = Math.max(minDur, Number((drag.origDur + deltaSec).toFixed(2)));
      if (drag.type === 'video') {
        onUpdateVideoClip?.(drag.clipId, { durationSec: nextDur });
      } else {
        onUpdateAudioClip?.(drag.clipId, { durationSec: nextDur });
      }
    } else {
      const maxShift = drag.origDur - minDur;
      const clampedShift = Math.max(-drag.origStart, Math.min(maxShift, deltaSec));
      const nextStart = Math.max(0, Number((drag.origStart + clampedShift).toFixed(2)));
      const nextDur = Math.max(minDur, Number((drag.origDur - clampedShift).toFixed(2)));
      const nextTrimIn = Math.max(0, Number((drag.origTrimIn + clampedShift).toFixed(2)));
      if (drag.type === 'video') {
        onUpdateVideoClip?.(drag.clipId, { startSec: nextStart, durationSec: nextDur, trimInSec: nextTrimIn });
      } else {
        onUpdateAudioClip?.(drag.clipId, { startSec: nextStart, durationSec: nextDur, trimInSec: nextTrimIn });
      }
    }
  };

  const handleTrimEnd = (e: React.PointerEvent<HTMLElement>) => {
    if (!trimDragRef.current) return;
    e.stopPropagation();
    trimDragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Number((ratio * safeDur).toFixed(2)));
    setShowAddMenu(null);
  };

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files || []).filter(
      (f) => isVideoFile(f) || isImageFile(f) || isAudioFile(f)
    );
    if (files.length > 0 && onAddMediaFiles) {
      const rect = trackContainerRef.current?.getBoundingClientRect();
      const dropSec = rect
        ? Number((Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))) * safeDur).toFixed(2))
        : currentTimeSec;
      onAddMediaFiles(files, dropSec);
    }
  };

  const canSplit = Boolean(
    onSplitAtPlayhead &&
      ((selectedVideoClip &&
        currentTimeSec > selectedVideoClip.startSec + 0.3 &&
        currentTimeSec < selectedVideoClip.startSec + selectedVideoClip.durationSec - 0.3) ||
        (selectedAudioClip &&
          currentTimeSec > selectedAudioClip.startSec + 0.3 &&
          currentTimeSec < selectedAudioClip.startSec + selectedAudioClip.durationSec - 0.3))
  );

  if (isHidden) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-2.5 flex items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-3 text-xs min-w-0">
          {onTogglePlay && (
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center cursor-pointer hover:bg-slate-800 shrink-0"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
          )}
          <span className="font-semibold text-slate-900">Timeline</span>
          <span className="font-mono tabular-nums text-slate-500 truncate">
            {formatTimecode(currentTimeSec)} / {formatTimecode(safeDur)}
          </span>
          <span className="hidden sm:inline text-slate-400">
            {videoClips.length} clips · {audioClips.length} audio · {sfxCues.length} SFX
          </span>
        </div>
        {onToggleHide && (
          <button
            type="button"
            onClick={onToggleHide}
            aria-label="Show timeline"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 cursor-pointer shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            Show timeline
          </button>
        )}
      </div>
    );
  }

  const renderAddPopover = (anchor: 'toolbar' | 'track') =>
    showAddMenu === anchor ? (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute z-40 w-56 rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 space-y-0.5 text-xs ${
          anchor === 'track' ? 'bottom-full right-0 mb-2' : 'top-full left-0 mt-1.5'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setShowAddMenu(null);
            fileInputVideoRef.current?.click();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-800 hover:bg-slate-100 font-medium cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <div>
            <span className="block">Upload video or image</span>
            <span className="block text-[10px] text-slate-500">MP4, MOV, WebM, PNG, JPG</span>
          </div>
        </button>
        {onAddBlankScene && (
          <button
            type="button"
            onClick={() => {
              setShowAddMenu(null);
              onAddBlankScene(currentTimeSec);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-800 hover:bg-slate-100 font-medium cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <div>
              <span className="block">Add blank scene</span>
              <span className="block text-[10px] text-slate-500">Solid color title card</span>
            </div>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setShowAddMenu(null);
            fileInputAudioRef.current?.click();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-800 hover:bg-slate-100 font-medium cursor-pointer"
        >
          <Music2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <div>
            <span className="block">Add audio file</span>
            <span className="block text-[10px] text-slate-500">MP3, WAV, M4A, OGG</span>
          </div>
        </button>
        {onOpenStockMedia && (
          <button
            type="button"
            onClick={() => {
              setShowAddMenu(null);
              onOpenStockMedia();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-800 hover:bg-slate-100 font-medium cursor-pointer border-t border-slate-100 mt-1 pt-2"
          >
            <Film className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <div>
              <span className="block">Stock photos &amp; videos</span>
              <span className="block text-[10px] text-slate-500">Free media library</span>
            </div>
          </button>
        )}
      </div>
    ) : null;

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDropFiles}
      className={`rounded-2xl border bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.08)] transition-colors ${
        isDragOver ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/90'
      }`}
    >
      {/* Hidden multi-file inputs */}
      <input
        ref={fileInputVideoRef}
        type="file"
        multiple
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length && onAddMediaFiles) {
            onAddMediaFiles(e.target.files, currentTimeSec);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputAudioRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length && onAddMediaFiles) {
            onAddMediaFiles(e.target.files, currentTimeSec);
          }
          e.target.value = '';
        }}
      />

      {/* Top Drag Bar: Drag timeline up/down (or freely move when floating) */}
      {(onDragBarPointerDown || onChangeHeightScale) && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={isFloating ? 'Drag floating timeline' : 'Drag timeline up or down to resize'}
          title={
            isFloating
              ? 'Drag to move timeline panel anywhere on screen'
              : 'Drag up or down to adjust timeline height'
          }
          onPointerDown={(e) => {
            if (isFloating && onDragBarPointerDown) {
              onDragBarPointerDown(e);
            } else if (onChangeHeightScale) {
              e.preventDefault();
              dragStartRef.current = { y: e.clientY, scale: clampedScale };
              e.currentTarget.setPointerCapture(e.pointerId);
            }
          }}
          onPointerMove={(e) => {
            if (isFloating && onDragBarPointerMove) {
              onDragBarPointerMove(e);
            } else if (dragStartRef.current && onChangeHeightScale) {
              // Dragging UP increases timeline height; dragging DOWN decreases it
              const deltaY = dragStartRef.current.y - e.clientY;
              const next = Math.max(0.75, Math.min(2.6, dragStartRef.current.scale + deltaY / 90));
              onChangeHeightScale(Number(next.toFixed(2)));
            }
          }}
          onPointerUp={(e) => {
            if (isFloating && onDragBarPointerUp) {
              onDragBarPointerUp(e);
            } else {
              handleResizePointerUp(e);
            }
          }}
          onPointerCancel={(e) => {
            if (isFloating && onDragBarPointerUp) {
              onDragBarPointerUp(e);
            } else {
              handleResizePointerUp(e);
            }
          }}
          className={`flex items-center justify-center gap-1.5 py-1 rounded-t-2xl border-b transition-colors touch-none select-none ${
            isFloating
              ? 'bg-slate-900 text-slate-300 hover:text-white border-slate-800 cursor-grab active:cursor-grabbing'
              : 'bg-slate-50/80 hover:bg-slate-100 text-slate-400 hover:text-slate-600 border-slate-100 cursor-ns-resize'
          }`}
        >
          {isFloating ? (
            <>
              <Move className="w-3 h-3" />
              <span className="text-[10px] font-medium tracking-tight">Drag to move timeline</span>
            </>
          ) : (
            <>
              <GripHorizontal className="w-4 h-3" />
              <span className="text-[9.5px] font-medium tracking-tight">Drag up / down</span>
            </>
          )}
        </div>
      )}

      {/* Top Transport & Editing Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-100">
        {/* Left tools */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAddMenu((m) => (m === 'toolbar' ? null : 'toolbar'))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add media
            </button>
            {renderAddPopover('toolbar')}
          </div>

          {onToggleCaptions && (
            <button
              type="button"
              onClick={onToggleCaptions}
              title={showCaptions ? 'Hide captions' : 'Show captions'}
              aria-pressed={showCaptions}
              className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                showCaptions
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-500 hover:text-slate-900'
              }`}
            >
              <Captions className="w-3.5 h-3.5" />
              CC
            </button>
          )}

          {onSplitAtPlayhead && (
            <button
              type="button"
              disabled={!canSplit}
              onClick={onSplitAtPlayhead}
              title={canSplit ? 'Split selected clip at playhead' : 'Select a clip and move playhead inside it to split'}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Split</span>
            </button>
          )}

          {onToggleAllSfx && (
            <button
              type="button"
              onClick={onToggleAllSfx}
              aria-pressed={sfxEnabled}
              title={sfxEnabled ? 'Disable all audio SFX' : 'Enable all audio SFX'}
              className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                sfxEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {sfxEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{sfxEnabled ? 'SFX On' : 'SFX Off'}</span>
            </button>
          )}
        </div>

        {/* Center transport clock */}
        <div className="flex items-center gap-2.5">
          <span className="font-mono tabular-nums text-xs font-semibold text-slate-800">
            {formatTimecode(currentTimeSec)}
          </span>
          {onTogglePlay && (
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause timeline' : 'Play timeline'}
              className="w-8 h-8 rounded-full bg-blue-600 text-white hover:bg-blue-700 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
          )}
          <span className="font-mono tabular-nums text-xs text-slate-400">
            {formatTimecode(safeDur)}
          </span>
        </div>

        {/* Right zoom / size / hide controls */}
        <div className="flex items-center gap-1.5">
          <div className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              aria-label="Zoom out timeline"
              title="Zoom out"
              disabled={zoom <= 1}
              className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-35 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums text-[10.5px] font-semibold text-slate-600 min-w-[34px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
              aria-label="Zoom in timeline"
              title="Zoom in"
              disabled={zoom >= 3}
              className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-35 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {onChangeHeightScale && (
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200/80" role="group" aria-label="Timeline height presets">
              {[
                { label: 'S', title: 'Compact timeline', value: 0.85 },
                { label: 'M', title: 'Default timeline', value: 1 },
                { label: 'L', title: 'Tall timeline', value: 1.6 },
              ].map((preset) => {
                const active = Math.abs(clampedScale - preset.value) < 0.12;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.title}
                    onClick={() => onChangeHeightScale(preset.value)}
                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors cursor-pointer ${
                      active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}

          {onToggleFloat && (
            <button
              type="button"
              onClick={onToggleFloat}
              aria-pressed={isFloating}
              aria-label={isFloating ? 'Dock timeline' : 'Float timeline'}
              title={isFloating ? 'Snap timeline back to bottom' : 'Float timeline so you can drag it up and down anywhere'}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer transition-colors ${
                isFloating
                  ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {isFloating ? <PanelBottom className="w-3 h-3" /> : <PictureInPicture2 className="w-3 h-3" />}
              <span className="hidden md:inline">{isFloating ? 'Dock' : 'Float'}</span>
            </button>
          )}

          {onToggleHide && (
            <button
              type="button"
              onClick={onToggleHide}
              aria-label="Hide timeline"
              title="Hide timeline"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            >
              <EyeOff className="w-3 h-3" />
              <span className="hidden md:inline">Hide</span>
            </button>
          )}
        </div>
      </div>

      {/* Multi-Track Body: Fixed track headers left + horizontally scrollable track lanes right */}
      <div className="flex min-w-0">
        {/* Track Labels Column */}
        <div className="w-[86px] sm:w-[104px] shrink-0 border-r border-slate-100 bg-slate-50/70 select-none flex flex-col">
          {/* Ruler spacer */}
          <div className="h-6 border-b border-slate-100 px-2 flex items-center text-[9.5px] font-mono text-slate-400">
            TRACK
          </div>
          {/* V1 */}
          <div
            style={{ height: `${videoTrackPx + 6}px` }}
            className="px-2 border-b border-slate-100 flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-700"
          >
            <span className="w-1.5 h-3.5 rounded-full bg-blue-500 shrink-0" />
            <span className="truncate">V1 Scenes</span>
          </div>
          {/* V2 */}
          {brollClips.length > 0 && (
            <div
              style={{ height: `${brollTrackPx + 6}px` }}
              className="px-2 border-b border-slate-100 flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-700"
            >
              <span className="w-1.5 h-3.5 rounded-full bg-sky-500 shrink-0" />
              <span className="truncate">V2 B-roll</span>
            </div>
          )}
          {/* C1 */}
          <div
            style={{ height: `${captionTrackPx + 6}px` }}
            className="px-2 border-b border-slate-100 flex items-center justify-between gap-1 text-[10.5px] font-semibold text-slate-700"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-1.5 h-3.5 rounded-full bg-indigo-500 shrink-0" />
              <span className="truncate">C1 Text</span>
            </div>
            {onAddCaption && (
              <button
                type="button"
                onClick={() => {
                  onSelectVideoClip?.(null);
                  onSelectAudioClip?.(null);
                  onSelectCue?.(null);
                  onAddCaption();
                }}
                title="Add caption line"
                aria-label="Add caption line"
                className="w-4 h-4 rounded hover:bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            )}
          </div>
          {/* A1 */}
          <div
            style={{ height: `${audioTrackPx + 6}px` }}
            className="px-2 border-b border-slate-100 flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-700"
          >
            <span className="w-1.5 h-3.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">A1 Audio</span>
          </div>
          {/* A2 */}
          <div
            style={{ height: `${sfxTrackPx + 6}px` }}
            className="px-2 flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-700"
          >
            <span className="w-1.5 h-3.5 rounded-full bg-amber-500 shrink-0" />
            <span className="truncate">A2 SFX</span>
          </div>
        </div>

        {/* Scrollable Track Lanes */}
        <div ref={scrollAreaRef} className="flex-1 min-w-0 overflow-x-auto studio-scroll relative">
          <div
            ref={trackContainerRef}
            style={{ width: `${Math.max(100, Math.round(zoom * 100))}%` }}
            className="relative min-w-full"
          >
            {/* Time ruler */}
            <div
              onClick={handleTrackClick}
              className="h-6 border-b border-slate-100 flex items-center justify-between px-2 text-[9.5px] font-mono tabular-nums text-slate-400 cursor-pointer bg-slate-50/40"
            >
              {ticks.map((sec, idx) => (
                <span key={idx}>{formatTimecode(sec)}</span>
              ))}
            </div>

            {/* Interactive stacked tracks */}
            <div
              role="slider"
              aria-label="Reel timeline scrubber"
              aria-valuemin={0}
              aria-valuemax={safeDur}
              aria-valuenow={Math.round(currentTimeSec)}
              tabIndex={0}
              onClick={handleTrackClick}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') onSeek(Math.min(safeDur, currentTimeSec + 1));
                if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTimeSec - 1));
              }}
              className="relative select-none cursor-pointer"
            >
              {/* V1: Video / Image / Blank Scene Sequence Track */}
              <div
                style={{ height: `${videoTrackPx + 6}px` }}
                className="relative border-b border-slate-100 px-1 flex items-center"
              >
                {videoClips.length === 0 ? (
                  <div className="w-full h-[calc(100%-8px)] flex items-center gap-1.5">
                    {/* Base source reel clip block */}
                    <div
                      className="flex-1 h-full rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-blue-50/50 hover:border-blue-300 transition-colors flex items-center justify-between px-3 gap-2 min-w-0"
                    >
                      <div className="flex items-center gap-2 min-w-0 text-[11px] text-slate-600">
                        <Film className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="font-medium truncate">
                          Main reel ({formatTimecode(startSec)}–{formatTimecode(startSec + (durationSec || 30))}) · Drop video, image, or audio files here
                        </span>
                      </div>
                      <div className="relative shrink-0 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowAddMenu((m) => (m === 'track' ? null : 'track'));
                          }}
                          className="w-7 h-7 rounded-md bg-slate-900 text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                          title="Add clip, blank scene, or audio"
                          aria-label="Add media to track"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {renderAddPopover('track')}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="relative w-full h-[calc(100%-8px)] pr-9">
                    {videoClips.map((clip) => {
                      const leftPct = Math.max(0, Math.min(99, (clip.startSec / safeDur) * 100));
                      const widthPct = Math.max(
                        3,
                        Math.min(100 - leftPct, (clip.durationSec / safeDur) * 100)
                      );
                      const isSelected = selectedVideoClip?.id === clip.id;
                      return (
                        <div
                          key={clip.id}
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                            backgroundColor: clip.kind === 'blank' ? clip.color : undefined,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectVideoClip?.(isSelected ? null : clip.id);
                            onSelectAudioClip?.(null);
                            onSelectCue?.(null);
                            onSelectCaption?.(null);
                            onSeek(clip.startSec);
                          }}
                          title={`${clip.label} · ${formatTimecode(clip.startSec)}–${formatTimecode(clip.startSec + clip.durationSec)}`}
                          className={`group absolute top-0 bottom-0 rounded-md overflow-hidden flex items-center border transition-shadow cursor-pointer ${
                            clip.kind !== 'blank' ? 'bg-slate-900 text-white' : 'text-white'
                          } ${
                            isSelected
                              ? 'ring-2 ring-blue-600 border-blue-400 z-20 shadow-md'
                              : 'border-slate-700/70 hover:border-blue-400 z-10'
                          }`}
                        >
                          {clip.kind === 'image' && clip.url && (
                            <img
                              src={clip.url}
                              alt={clip.label}
                              className="absolute inset-0 w-full h-full object-cover opacity-70 pointer-events-none"
                            />
                          )}
                          {clip.kind === 'video' && clip.url && (
                            <video
                              src={clip.url}
                              muted
                              playsInline
                              className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
                            />
                          )}
                          <div className="relative z-10 flex items-center gap-1 px-2 min-w-0 drop-shadow-xs">
                            {clip.kind === 'video' ? (
                              <Film className="w-3 h-3 shrink-0" />
                            ) : clip.kind === 'image' ? (
                              <ImageIcon className="w-3 h-3 shrink-0" />
                            ) : (
                              <Layers className="w-3 h-3 shrink-0" />
                            )}
                            <span className="text-[10px] font-semibold truncate">{clip.label}</span>
                            <span className="text-[9px] font-mono opacity-80 shrink-0 hidden sm:inline">
                              {clip.durationSec.toFixed(1)}s
                            </span>
                          </div>
                          {/* Left/right trim handles */}
                          <div
                            role="presentation"
                            title="Drag to trim clip start"
                            onPointerDown={(e) => handleTrimStart(e, 'video', clip, 'left')}
                            onPointerMove={handleTrimMove}
                            onPointerUp={handleTrimEnd}
                            onPointerCancel={handleTrimEnd}
                            className="absolute left-0 top-0 bottom-0 w-2 bg-white/0 hover:bg-blue-400/90 group-hover:bg-white/30 cursor-ew-resize z-20"
                          />
                          <div
                            role="presentation"
                            title="Drag to trim clip end"
                            onPointerDown={(e) => handleTrimStart(e, 'video', clip, 'right')}
                            onPointerMove={handleTrimMove}
                            onPointerUp={handleTrimEnd}
                            onPointerCancel={handleTrimEnd}
                            className="absolute right-0 top-0 bottom-0 w-2 bg-white/0 hover:bg-blue-400/90 group-hover:bg-white/30 cursor-ew-resize z-20"
                          />
                        </div>
                      );
                    })}
                    {/* Trailing + button */}
                    <div className="absolute right-0 top-0 bottom-0 flex items-center">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowAddMenu((m) => (m === 'track' ? null : 'track'));
                        }}
                        title="Add clip, blank scene, or audio"
                        aria-label="Add media to track"
                        className="w-7 h-full rounded-md bg-slate-900 text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      {renderAddPopover('track')}
                    </div>
                  </div>
                )}
              </div>

              {/* V2: B-roll overlay track */}
              {brollClips.length > 0 && (
                <div
                  style={{ height: `${brollTrackPx + 6}px` }}
                  className="relative border-b border-slate-100"
                >
                  {brollClips.map((clip) => {
                    const leftPct = Math.max(0, Math.min(100, (clip.startSec / safeDur) * 100));
                    const widthPct = Math.max(
                      2.5,
                      Math.min(100 - leftPct, ((Math.max(clip.startSec + 0.5, clip.endSec) - clip.startSec) / safeDur) * 100)
                    );
                    return (
                      <button
                        key={clip.id}
                        type="button"
                        title={`B-roll (${clip.mediaType}): ${clip.keyword} (${formatTimecode(clip.startSec)}–${formatTimecode(clip.endSec)})`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSeek(clip.startSec);
                        }}
                        className={`absolute top-1 bottom-1 rounded-[4px] border text-[9px] font-semibold truncate px-1.5 text-left cursor-pointer flex items-center gap-1 ${
                          clip.enabled
                            ? clip.mediaType === 'vector'
                              ? 'bg-indigo-100 border-indigo-400 text-indigo-900 hover:bg-indigo-200'
                              : 'bg-sky-100 border-sky-400 text-sky-900 hover:bg-sky-200'
                            : 'bg-slate-200/70 border-slate-300 text-slate-500 line-through opacity-70'
                        }`}
                      >
                        <Film className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{clip.keyword}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* C1: Captions track */}
              <div
                style={{ height: `${captionTrackPx + 6}px` }}
                className="relative border-b border-slate-100"
              >
                {showCaptions ? (
                  captions.length > 0 ? (
                    captions.map((seg, idx) => {
                      const leftPct = Math.max(0, Math.min(99, (seg.startSec / safeDur) * 100));
                      const widthPct = Math.max(
                        2.5,
                        Math.min(100 - leftPct, ((Math.max(seg.startSec + 0.3, seg.endSec) - seg.startSec) / safeDur) * 100)
                      );
                      const isSelected = selectedCaption?.idx === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`Edit caption ${idx + 1}: ${seg.text}`}
                          aria-pressed={isSelected}
                          title={`${formatTimecode(seg.startSec)}–${formatTimecode(seg.endSec)}: ${seg.text} — Click to edit`}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectCaption?.(isSelected ? null : idx);
                            onSelectVideoClip?.(null);
                            onSelectAudioClip?.(null);
                            onSelectCue?.(null);
                            onSeek(seg.startSec);
                          }}
                          className={`absolute top-1 bottom-1 rounded-[4px] border text-[9px] font-medium truncate px-1.5 flex items-center text-left cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-indigo-600 border-indigo-700 text-white ring-2 ring-indigo-300 z-20 shadow-xs'
                              : 'bg-indigo-50 border-indigo-300 text-indigo-900 hover:bg-indigo-100 hover:border-indigo-400 z-10'
                          }`}
                        >
                          <span className="truncate">{seg.text || seg.emphasisWord || `Caption ${idx + 1}`}</span>
                        </button>
                      );
                    })
                  ) : (
                    <div className="px-2 flex items-center gap-2 h-full">
                      <span className="text-[10px] text-slate-400">No captions yet</span>
                      {onAddCaption && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectVideoClip?.(null);
                            onSelectAudioClip?.(null);
                            onSelectCue?.(null);
                            onAddCaption();
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          Add caption
                        </button>
                      )}
                    </div>
                  )
                ) : (
                  <span className="text-[10px] text-slate-400 px-2 flex items-center h-full">
                    Captions hidden (toggle CC to show)
                  </span>
                )}
              </div>

              {/* A1: Separate Audio Track (Add audio files, trim, mute, volume, delete) */}
              <div
                style={{ height: `${audioTrackPx + 6}px` }}
                className="relative border-b border-slate-100 px-1 flex items-center"
              >
                {audioClips.length === 0 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputAudioRef.current?.click();
                    }}
                    className="w-full h-[calc(100%-8px)] rounded-md border border-dashed border-emerald-300/80 bg-emerald-50/40 hover:bg-emerald-50 text-emerald-800 text-[10.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Music2 className="w-3.5 h-3.5" />
                    Add audio (MP3, WAV, M4A, OGG)
                  </button>
                ) : (
                  <div className="relative w-full h-[calc(100%-8px)] pr-8">
                    {audioClips.map((clip) => {
                      const leftPct = Math.max(0, Math.min(99, (clip.startSec / safeDur) * 100));
                      const widthPct = Math.max(
                        3,
                        Math.min(100 - leftPct, (clip.durationSec / safeDur) * 100)
                      );
                      const isSelected = selectedAudioClip?.id === clip.id;
                      return (
                        <div
                          key={clip.id}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectAudioClip?.(isSelected ? null : clip.id);
                            onSelectVideoClip?.(null);
                            onSelectCue?.(null);
                            onSelectCaption?.(null);
                            onSeek(clip.startSec);
                          }}
                          title={`${clip.label} · ${formatTimecode(clip.startSec)}–${formatTimecode(clip.startSec + clip.durationSec)}${clip.muted ? ' (muted)' : ''}`}
                          className={`group absolute top-0 bottom-0 rounded-md overflow-hidden flex items-center px-2 border cursor-pointer ${
                            clip.muted
                              ? 'bg-slate-200 border-slate-400 text-slate-600'
                              : 'bg-emerald-600 border-emerald-700 text-white'
                          } ${isSelected ? 'ring-2 ring-emerald-900 z-20 shadow-md' : 'z-10'}`}
                        >
                          {/* Subtle waveform stripe texture */}
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 opacity-20 pointer-events-none"
                            style={{
                              backgroundImage:
                                'repeating-linear-gradient(90deg, rgba(255,255,255,0.75) 0 2px, transparent 2px 6px)',
                            }}
                          />
                          <div className="relative z-10 flex items-center gap-1 min-w-0">
                            {clip.muted ? (
                              <VolumeX className="w-3 h-3 shrink-0" />
                            ) : (
                              <Music2 className="w-3 h-3 shrink-0" />
                            )}
                            <span className="text-[10px] font-semibold truncate">{clip.label}</span>
                          </div>
                          {/* Left/right audio trim handles */}
                          <div
                            role="presentation"
                            title="Drag to trim audio start"
                            onPointerDown={(e) => handleTrimStart(e, 'audio', clip, 'left')}
                            onPointerMove={handleTrimMove}
                            onPointerUp={handleTrimEnd}
                            onPointerCancel={handleTrimEnd}
                            className="absolute left-0 top-0 bottom-0 w-2 bg-white/0 hover:bg-white/60 cursor-ew-resize z-20"
                          />
                          <div
                            role="presentation"
                            title="Drag to trim audio end"
                            onPointerDown={(e) => handleTrimStart(e, 'audio', clip, 'right')}
                            onPointerMove={handleTrimMove}
                            onPointerUp={handleTrimEnd}
                            onPointerCancel={handleTrimEnd}
                            className="absolute right-0 top-0 bottom-0 w-2 bg-white/0 hover:bg-white/60 cursor-ew-resize z-20"
                          />
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputAudioRef.current?.click();
                      }}
                      title="Add another audio clip"
                      aria-label="Add audio file"
                      className="absolute right-0 top-0 bottom-0 w-6 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* A2: SFX Markers track */}
              <div style={{ height: `${sfxTrackPx + 6}px` }} className="relative">
                {sfxEnabled && sfxCues.length > 0 ? (
                  sfxCues.map((cue) => {
                    const leftPct = Math.max(1.5, Math.min(98.5, (cue.triggerSec / safeDur) * 100));
                    const isSelected = selectedCue?.id === cue.id;
                    return (
                      <button
                        key={cue.id}
                        type="button"
                        aria-label={`Select sound effect ${cue.label} at ${formatTimecode(cue.triggerSec)}`}
                        aria-pressed={isSelected}
                        title={`${cue.label} · ${formatTimecode(cue.triggerSec)}${cue.muted ? ' (muted)' : ''} — Click to edit or delete`}
                        style={{ left: `${leftPct}%` }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSeek(cue.triggerSec);
                          onSelectCue?.(isSelected ? null : cue.id);
                          onSelectVideoClip?.(null);
                          onSelectAudioClip?.(null);
                          onSelectCaption?.(null);
                          if (!cue.muted) onAuditionCue?.(cue);
                        }}
                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full border shadow-xs transition-transform cursor-pointer flex items-center justify-center ${
                          isSelected
                            ? 'w-4 h-4 ring-2 ring-slate-900 ring-offset-1 scale-110 z-30'
                            : 'w-3 h-3 hover:scale-125 z-10'
                        } ${
                          cue.muted
                            ? 'bg-slate-300 border-slate-400 opacity-70'
                            : cue.isCustom
                              ? 'bg-fuchsia-500 border-fuchsia-700'
                              : PIN_COLOR[cue.category]
                        }`}
                      >
                        {cue.muted && <VolumeX className="w-2 h-2 text-slate-700" />}
                      </button>
                    );
                  })
                ) : sfxEnabled ? (
                  <span className="text-[10px] text-slate-400 px-2 flex items-center h-full">
                    No SFX markers
                  </span>
                ) : (
                  <div className="flex items-center justify-between px-2 h-full">
                    <span className="text-[10px] text-slate-400">All audio SFX disabled</span>
                    {onToggleAllSfx && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleAllSfx();
                        }}
                        className="text-[10px] font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                      >
                        Enable all SFX
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Live vertical playhead across all tracks */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-red-500 -translate-x-1/2 z-30"
              >
                <div className="w-2.5 h-2.5 rounded-full bg-red-500 -ml-[4px] -mt-1.5 shadow-xs" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Inline Selected Video / Scene Clip Inspector */}
      {selectedVideoClip && (
        <div className="mx-3 my-2 rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-semibold text-blue-900 shrink-0">
            {selectedVideoClip.kind === 'blank' ? 'Scene' : selectedVideoClip.kind === 'video' ? 'Video clip' : 'Image clip'}
          </span>
          <input
            type="text"
            aria-label="Clip label"
            value={selectedVideoClip.label}
            onChange={(e) => onUpdateVideoClip?.(selectedVideoClip.id, { label: e.target.value.slice(0, 48) })}
            className="w-36 px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-900 font-medium"
          />
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Start</span>
            <input
              type="number"
              step={0.5}
              min={0}
              max={600}
              value={selectedVideoClip.startSec}
              onChange={(e) =>
                onUpdateVideoClip?.(selectedVideoClip.id, {
                  startSec: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-14 px-1.5 py-1 rounded-md border border-slate-200 bg-white font-mono tabular-nums"
            />
          </label>
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Len</span>
            <input
              type="number"
              step={0.5}
              min={0.5}
              max={120}
              value={selectedVideoClip.durationSec}
              onChange={(e) =>
                onUpdateVideoClip?.(selectedVideoClip.id, {
                  durationSec: Math.max(0.5, Number(e.target.value) || 0.5),
                })
              }
              className="w-14 px-1.5 py-1 rounded-md border border-slate-200 bg-white font-mono tabular-nums"
            />
          </label>
          {selectedVideoClip.kind === 'video' && (
            <>
              <label className="inline-flex items-center gap-1 text-slate-600">
                <span>Speed</span>
                <select
                  value={selectedVideoClip.speed || 1}
                  onChange={(e) => onUpdateVideoClip?.(selectedVideoClip.id, { speed: Number(e.target.value) })}
                  className="px-1.5 py-1 rounded-md border border-slate-200 bg-white font-mono"
                >
                  {SPEED_OPTIONS.map((sp) => (
                    <option key={sp} value={sp}>{sp}×</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => onUpdateVideoClip?.(selectedVideoClip.id, { muted: !selectedVideoClip.muted })}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold cursor-pointer ${
                  selectedVideoClip.muted
                    ? 'bg-amber-100 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                {selectedVideoClip.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                {selectedVideoClip.muted ? 'Muted' : 'Audio'}
              </button>
            </>
          )}
          {selectedVideoClip.kind === 'blank' && (
            <div className="flex items-center gap-1">
              {SCENE_COLOR_SWATCHES.slice(0, 7).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  onClick={() => onUpdateVideoClip?.(selectedVideoClip.id, { color: hex })}
                  style={{ backgroundColor: hex }}
                  className={`w-4 h-4 rounded-sm border cursor-pointer ${
                    selectedVideoClip.color === hex ? 'border-slate-900 scale-110' : 'border-slate-300'
                  }`}
                />
              ))}
            </div>
          )}
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Opacity</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={selectedVideoClip.opacity ?? 1}
              onChange={(e) => onUpdateVideoClip?.(selectedVideoClip.id, { opacity: Number(e.target.value) })}
              className="w-16"
            />
          </label>
          <div className="ml-auto flex items-center gap-1">
            {onReorderVideoClip && (
              <>
                <button
                  type="button"
                  onClick={() => onReorderVideoClip(selectedVideoClip.id, -1)}
                  title="Move clip earlier"
                  className="p-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onReorderVideoClip(selectedVideoClip.id, 1)}
                  title="Move clip later"
                  className="p-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            {onDuplicateVideoClip && (
              <button
                type="button"
                onClick={() => onDuplicateVideoClip(selectedVideoClip.id)}
                title="Duplicate clip"
                className="p-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}
            {onDeleteVideoClip && (
              <button
                type="button"
                onClick={() => {
                  onDeleteVideoClip(selectedVideoClip.id);
                  onSelectVideoClip?.(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectVideoClip?.(null)}
              aria-label="Close clip options"
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Inline Selected Caption Text Editor (C1 Text track) */}
      {selectedCaption && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-3 my-2 rounded-xl border border-indigo-200 bg-indigo-50/75 p-2.5 space-y-2 text-[11px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-semibold shrink-0">
                <Captions className="w-3 h-3" />
                C1 Text · #{selectedCaption.idx + 1}
              </span>
              <span className="font-mono tabular-nums text-[10.5px] text-indigo-800/80 shrink-0">
                {formatTimecode(selectedCaption.seg.startSec)} – {formatTimecode(selectedCaption.seg.endSec)}
              </span>
            </div>
            <div className="flex items-center gap-1">
              {onAddCaption && (
                <button
                  type="button"
                  onClick={onAddCaption}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100 font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add line
                </button>
              )}
              {onDeleteCaption && (
                <button
                  type="button"
                  onClick={() => onDeleteCaption(selectedCaption.idx)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectCaption?.(null)}
                aria-label="Close caption editor"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-start gap-2">
            <label className="flex-1 min-w-[220px] flex items-start gap-1.5 text-slate-700">
              <span className="font-semibold shrink-0 pt-1.5">Text</span>
              <textarea
                rows={2}
                aria-label="Caption text"
                value={selectedCaption.seg.text}
                placeholder="Type caption text (press Enter for multiline)..."
                onChange={(e) =>
                  onUpdateCaption?.(selectedCaption.idx, { text: e.target.value })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Escape') onSelectCaption?.(null);
                }}
                className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-md border border-indigo-200 bg-white text-slate-900 font-medium resize-y leading-snug focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="font-semibold shrink-0">Highlight</span>
              <input
                type="text"
                aria-label="Highlight word"
                value={selectedCaption.seg.emphasisWord || ''}
                placeholder="Keyword"
                onChange={(e) =>
                  onUpdateCaption?.(selectedCaption.idx, { emphasisWord: e.target.value })
                }
                className="w-28 px-2 py-1.5 rounded-md border border-indigo-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </label>
            <label className="inline-flex items-center gap-1 text-slate-600">
              <span>Start</span>
              <input
                type="number"
                step={0.1}
                min={0}
                max={600}
                aria-label="Caption start time in seconds"
                value={selectedCaption.seg.startSec}
                onChange={(e) => {
                  const nextStart = Math.max(0, Number((Number(e.target.value) || 0).toFixed(1)));
                  const patch: Partial<CaptionSegment> = { startSec: nextStart };
                  if (nextStart >= selectedCaption.seg.endSec) {
                    patch.endSec = Number((nextStart + 0.5).toFixed(1));
                  }
                  onUpdateCaption?.(selectedCaption.idx, patch);
                }}
                className="w-16 px-1.5 py-1.5 rounded-md border border-indigo-200 bg-white font-mono tabular-nums"
              />
            </label>
            <label className="inline-flex items-center gap-1 text-slate-600">
              <span>End</span>
              <input
                type="number"
                step={0.1}
                min={0.1}
                max={600}
                aria-label="Caption end time in seconds"
                value={selectedCaption.seg.endSec}
                onChange={(e) => {
                  const nextEnd = Math.max(
                    selectedCaption.seg.startSec + 0.2,
                    Number((Number(e.target.value) || 0.2).toFixed(1))
                  );
                  onUpdateCaption?.(selectedCaption.idx, { endSec: nextEnd });
                }}
                className="w-16 px-1.5 py-1.5 rounded-md border border-indigo-200 bg-white font-mono tabular-nums"
              />
            </label>
          </div>
        </div>
      )}

      {/* Inline Selected Audio Clip Inspector */}
      {selectedAudioClip && (
        <div className="mx-3 my-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-semibold text-emerald-900 shrink-0">Audio clip</span>
          <input
            type="text"
            aria-label="Audio clip label"
            value={selectedAudioClip.label}
            onChange={(e) => onUpdateAudioClip?.(selectedAudioClip.id, { label: e.target.value.slice(0, 48) })}
            className="w-36 px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-900 font-medium"
          />
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Start</span>
            <input
              type="number"
              step={0.5}
              min={0}
              max={600}
              value={selectedAudioClip.startSec}
              onChange={(e) =>
                onUpdateAudioClip?.(selectedAudioClip.id, {
                  startSec: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-14 px-1.5 py-1 rounded-md border border-slate-200 bg-white font-mono tabular-nums"
            />
          </label>
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Len</span>
            <input
              type="number"
              step={0.5}
              min={0.5}
              max={300}
              value={selectedAudioClip.durationSec}
              onChange={(e) =>
                onUpdateAudioClip?.(selectedAudioClip.id, {
                  durationSec: Math.max(0.5, Number(e.target.value) || 0.5),
                })
              }
              className="w-14 px-1.5 py-1 rounded-md border border-slate-200 bg-white font-mono tabular-nums"
            />
          </label>
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Vol</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={selectedAudioClip.volume ?? 0.85}
              onChange={(e) => onUpdateAudioClip?.(selectedAudioClip.id, { volume: Number(e.target.value) })}
              className="w-16"
            />
            <span className="font-mono tabular-nums w-8">{Math.round((selectedAudioClip.volume ?? 0.85) * 100)}%</span>
          </label>
          <button
            type="button"
            onClick={() => onUpdateAudioClip?.(selectedAudioClip.id, { muted: !selectedAudioClip.muted })}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold cursor-pointer ${
              selectedAudioClip.muted
                ? 'bg-amber-100 border-amber-300 text-amber-800'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            {selectedAudioClip.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            {selectedAudioClip.muted ? 'Muted' : 'Mute'}
          </button>
          <div className="ml-auto flex items-center gap-1">
            {onDeleteAudioClip && (
              <button
                type="button"
                onClick={() => {
                  onDeleteAudioClip(selectedAudioClip.id);
                  onSelectAudioClip?.(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectAudioClip?.(null)}
              aria-label="Close audio clip options"
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Selected SFX Effect Editor Bar (kept complete with grouped all-SFX dropdown) */}
      {selectedCue && (
        <div className="mx-3 my-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold shrink-0 ${
                  selectedCue.isCustom
                    ? 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200'
                    : SFX_CATEGORY_META[selectedCue.category].badgeClass
                }`}
              >
                {selectedCue.isCustom ? 'Custom' : SFX_CATEGORY_META[selectedCue.category].shortLabel}
              </span>
              <span className="text-[11px] font-semibold text-slate-900 truncate">
                {selectedCue.label}
              </span>
              <span className="text-[10.5px] font-mono tabular-nums text-slate-500 shrink-0">
                {formatTimecode(selectedCue.triggerSec)}
              </span>
            </div>
            <button
              type="button"
              aria-label="Close selected sound effect options"
              onClick={() => onSelectCue?.(null)}
              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {sfxOptions.length > 0 && onChangeCueSfx && (
              <div className="flex items-center gap-1.5 flex-1 min-w-[190px]">
                <label
                  htmlFor={`timeline-sfx-select-${selectedCue.id}`}
                  className="text-[10.5px] font-semibold text-slate-600 shrink-0"
                >
                  Sound ({sfxOptions.length})
                </label>
                <select
                  id={`timeline-sfx-select-${selectedCue.id}`}
                  aria-label="Change selected sound effect"
                  value={selectedCue.sfxId}
                  onChange={(e) => onChangeCueSfx(selectedCue.id, e.target.value)}
                  className="flex-1 min-w-[140px] px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
                >
                  {groupedOptions.riser.length > 0 && (
                    <optgroup label={`Risers (${groupedOptions.riser.length})`}>
                      {groupedOptions.riser.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}{o.durationLabel ? ` · ${o.durationLabel}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedOptions.whoosh.length > 0 && (
                    <optgroup label={`Whooshes (${groupedOptions.whoosh.length})`}>
                      {groupedOptions.whoosh.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}{o.durationLabel ? ` · ${o.durationLabel}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedOptions.pop.length > 0 && (
                    <optgroup label={`Pops (${groupedOptions.pop.length})`}>
                      {groupedOptions.pop.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}{o.durationLabel ? ` · ${o.durationLabel}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedOptions.custom.length > 0 && (
                    <optgroup label={`My uploads (${groupedOptions.custom.length})`}>
                      {groupedOptions.custom.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}{o.durationLabel ? ` · ${o.durationLabel}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedOptions.other.length > 0 && (
                    <optgroup label={`Other (${groupedOptions.other.length})`}>
                      {groupedOptions.other.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}{o.durationLabel ? ` · ${o.durationLabel}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => onAuditionCue?.(selectedCue)}
              title="Play sound effect"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current text-blue-600" />
              Play
            </button>

            {onNudgeCue && (
              <>
                <button
                  type="button"
                  onClick={() => onNudgeCue(selectedCue.id, -0.25)}
                  title="Nudge 0.25s earlier"
                  aria-label="Nudge effect earlier"
                  className="p-1 bg-white border border-slate-200 rounded-md text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNudgeCue(selectedCue.id, 0.25)}
                  title="Nudge 0.25s later"
                  aria-label="Nudge effect later"
                  className="p-1 bg-white border border-slate-200 rounded-md text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {onToggleMuteCue && (
              <button
                type="button"
                onClick={() => onToggleMuteCue(selectedCue.id)}
                title={selectedCue.muted ? 'Unmute effect' : 'Mute effect'}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                  selectedCue.muted
                    ? 'bg-amber-100 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {selectedCue.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                {selectedCue.muted ? 'Muted' : 'Mute'}
              </button>
            )}

            {onDeleteCue && (
              <button
                type="button"
                onClick={() => {
                  onDeleteCue(selectedCue.id);
                  onSelectCue?.(null);
                }}
                title="Delete sound effect from timeline"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-red-600 hover:bg-red-700 text-white rounded-md cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            )}
          </div>
        </div>
      )}

      {/* Subtle Bottom Status Legend + Resize Handle */}
      <div className="px-3.5 py-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
        <div className="flex flex-wrap items-center gap-3">
          <span>Drag edges to trim</span>
          <span aria-hidden="true">·</span>
          <span>Click C1 Text to edit captions</span>
          <span aria-hidden="true">·</span>
          <span>Drop MP4 / PNG / MP3 onto tracks</span>
          {videoClips.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-600">{videoClips.length} scenes</span>
            </>
          )}
          {audioClips.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-emerald-700">{audioClips.length} audio tracks</span>
            </>
          )}
        </div>
        {onChangeHeightScale && (
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Drag to adjust timeline height"
            title="Drag vertically to resize timeline tracks"
            onPointerDown={handleResizePointerDown}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            className="px-3 py-0.5 rounded hover:bg-slate-100 text-slate-300 hover:text-slate-600 cursor-ns-resize touch-none select-none flex items-center gap-1"
          >
            <Minus className="w-2.5 h-2.5" />
            <GripHorizontal className="w-4 h-3" />
            <Minus className="w-2.5 h-2.5" />
          </div>
        )}
      </div>
    </div>
  );
}
