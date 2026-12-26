import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  mainReelOffsetSec?: number;
  mainReelTitle?: string;
  showV1?: boolean;
  showV2?: boolean;
  showA1?: boolean;
  onToggleTrackVisible?: (track: 'v1' | 'v2' | 'a1') => void;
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
  onUpdateMainReelOffset?: (offsetSec: number) => void;
  onUpdateMainReelDuration?: (durationSec: number) => void;
  onUpdateBrollClip?: (clipId: string, patch: Partial<BrollClip>) => void;
  onDeleteBrollClip?: (clipId: string) => void;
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
const EMPTY_BROLL_CLIPS: BrollClip[] = [];
const EMPTY_VIDEO_CLIPS: TimelineVideoClip[] = [];
const EMPTY_AUDIO_CLIPS: TimelineAudioClip[] = [];
const EMPTY_SFX_OPTIONS: TimelineSfxOption[] = [];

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
  brollClips = EMPTY_BROLL_CLIPS,
  videoClips = EMPTY_VIDEO_CLIPS,
  audioClips = EMPTY_AUDIO_CLIPS,
  mainReelOffsetSec = 0,
  mainReelTitle = 'Main reel',
  showV1 = true,
  showV2 = true,
  showA1 = true,
  onToggleTrackVisible,
  selectedCueId = null,
  selectedVideoClipId = null,
  selectedAudioClipId = null,
  selectedCaptionIdx = null,
  sfxOptions = EMPTY_SFX_OPTIONS,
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
  onUpdateMainReelOffset,
  onUpdateMainReelDuration,
  onUpdateBrollClip,
  onDeleteBrollClip,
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
  const [addMenuState, setAddMenuState] = useState<{
    anchor: 'toolbar' | 'track';
    top: number;
    left: number;
  } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [mainReelSelected, setMainReelSelected] = useState(false);
  const [selectedBrollClipId, setSelectedBrollClipId] = useState<string | null>(null);

  const fileInputVideoRef = useRef<HTMLInputElement | null>(null);
  const fileInputAudioRef = useRef<HTMLInputElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const trackContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ y: number; scale: number } | null>(null);
  const suppressNextClickRef = useRef(false);
  const trimDragRef = useRef<{
    type: 'main' | 'video' | 'audio' | 'broll' | 'caption';
    clipId: string;
    edge: 'left' | 'right';
    startX: number;
    containerWidth: number;
    origStart: number;
    origDur: number;
    origTrimIn: number;
  } | null>(null);
  const moveDragRef = useRef<{
    type: 'main' | 'video' | 'audio' | 'broll' | 'caption' | 'sfx';
    clipId?: string;
    startX: number;
    containerWidth: number;
    origStart: number;
    origDur: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!addMenuState) return;
    const closeMenu = () => setAddMenuState(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [addMenuState]);

  const openAddMenu = (anchor: 'toolbar' | 'track', buttonEl: HTMLElement) => {
    setAddMenuState((prev) => {
      if (prev?.anchor === anchor) return null;
      const rect = buttonEl.getBoundingClientRect();
      const menuW = 232;
      const estimatedMenuH = 224;
      // Always prefer opening downward so all menu items are visible below the track/toolbar
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const top =
        spaceBelow >= 120
          ? Math.min(rect.bottom + 6, window.innerHeight - Math.min(estimatedMenuH, spaceBelow))
          : Math.max(8, rect.bottom + 6 - Math.max(0, estimatedMenuH - spaceBelow));
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8));
      return { anchor, top, left };
    });
  };

  const mainReelStartSec = Math.max(0, Number(mainReelOffsetSec || 0));
  const mainReelDurSec = Math.max(1, Number(durationSec || 30));
  const mainReelEndSec = Number((mainReelStartSec + mainReelDurSec).toFixed(2));

  const nextVideoAppendSec = useMemo(() => {
    const vEnd = videoClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    return Number(Math.max(mainReelEndSec, vEnd).toFixed(2));
  }, [mainReelEndSec, videoClips]);

  const nextAudioAppendSec = useMemo(() => {
    const aEnd = audioClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    return Number(Math.max(mainReelEndSec, aEnd).toFixed(2));
  }, [mainReelEndSec, audioClips]);

  const contentEndSec = useMemo(() => {
    const bEnd = brollClips.reduce((m, c) => Math.max(m, c.endSec || 0), 0);
    return Math.max(mainReelEndSec, nextVideoAppendSec, nextAudioAppendSec, bEnd);
  }, [mainReelEndSec, nextVideoAppendSec, nextAudioAppendSec, brollClips]);

  // Leave visible trailing space right after the main reel/last clip for the "+" append button
  const tailReserveSec = Math.max(3, Number((contentEndSec * 0.14).toFixed(1)));
  const safeDur = Math.max(1, contentEndSec + tailReserveSec);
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

  const selectedBrollClip = useMemo(
    () => (selectedBrollClipId ? brollClips.find((c) => c.id === selectedBrollClipId) ?? null : null),
    [selectedBrollClipId, brollClips]
  );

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
    type: 'main' | 'video' | 'audio' | 'broll' | 'caption',
    clipId: string,
    origStart: number,
    origDur: number,
    origTrimIn: number,
    edge: 'left' | 'right'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const width = trackContainerRef.current?.getBoundingClientRect().width || 600;
    trimDragRef.current = {
      type,
      clipId,
      edge,
      startX: e.clientX,
      containerWidth: width,
      origStart,
      origDur,
      origTrimIn,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleTrimMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = trimDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const deltaPx = e.clientX - drag.startX;
    const deltaSec = (deltaPx / Math.max(1, drag.containerWidth)) * safeDur;
    const minDur = drag.type === 'caption' ? 0.3 : drag.type === 'main' ? 1 : 0.5;
    if (drag.edge === 'right') {
      const nextDur = Math.max(minDur, Number((drag.origDur + deltaSec).toFixed(2)));
      if (drag.type === 'main') {
        onUpdateMainReelDuration?.(nextDur);
      } else if (drag.type === 'video') {
        onUpdateVideoClip?.(drag.clipId, { durationSec: nextDur });
      } else if (drag.type === 'audio') {
        onUpdateAudioClip?.(drag.clipId, { durationSec: nextDur });
      } else if (drag.type === 'broll') {
        onUpdateBrollClip?.(drag.clipId, { endSec: Number((drag.origStart + nextDur).toFixed(2)) });
      } else if (drag.type === 'caption') {
        onUpdateCaption?.(Number(drag.clipId), { endSec: Number((drag.origStart + nextDur).toFixed(1)) });
      }
    } else {
      const maxShift = drag.origDur - minDur;
      const clampedShift = Math.max(-drag.origStart, Math.min(maxShift, deltaSec));
      const nextStart = Math.max(0, Number((drag.origStart + clampedShift).toFixed(2)));
      const nextDur = Math.max(minDur, Number((drag.origDur - clampedShift).toFixed(2)));
      const nextTrimIn = Math.max(0, Number((drag.origTrimIn + clampedShift).toFixed(2)));
      if (drag.type === 'main') {
        onUpdateMainReelOffset?.(nextStart);
        onUpdateMainReelDuration?.(nextDur);
      } else if (drag.type === 'video') {
        onUpdateVideoClip?.(drag.clipId, { startSec: nextStart, durationSec: nextDur, trimInSec: nextTrimIn });
      } else if (drag.type === 'audio') {
        onUpdateAudioClip?.(drag.clipId, { startSec: nextStart, durationSec: nextDur, trimInSec: nextTrimIn });
      } else if (drag.type === 'broll') {
        onUpdateBrollClip?.(drag.clipId, {
          startSec: nextStart,
          endSec: Number((drag.origStart + drag.origDur).toFixed(2)),
        });
      } else if (drag.type === 'caption') {
        onUpdateCaption?.(Number(drag.clipId), {
          startSec: Number(nextStart.toFixed(1)),
          endSec: Number((drag.origStart + drag.origDur).toFixed(1)),
        });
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

  const handleMoveStart = (
    e: React.PointerEvent<HTMLElement>,
    type: 'main' | 'video' | 'audio' | 'broll' | 'caption' | 'sfx',
    origStart: number,
    origDur: number,
    clipId?: string
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const width = trackContainerRef.current?.getBoundingClientRect().width || 600;
    moveDragRef.current = {
      type,
      clipId,
      startX: e.clientX,
      containerWidth: width,
      origStart,
      origDur,
      moved: false,
    };
    suppressNextClickRef.current = false;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleMoveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = moveDragRef.current;
    if (!drag) return;
    const deltaPx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(deltaPx) < 3) return;
    drag.moved = true;
    suppressNextClickRef.current = true;
    e.stopPropagation();
    const deltaSec = (deltaPx / Math.max(1, drag.containerWidth)) * safeDur;
    const nextStart = Math.max(0, Number((drag.origStart + deltaSec).toFixed(2)));
    if (drag.type === 'main') {
      onUpdateMainReelOffset?.(nextStart);
    } else if (drag.type === 'video' && drag.clipId) {
      onUpdateVideoClip?.(drag.clipId, { startSec: nextStart });
    } else if (drag.type === 'audio' && drag.clipId) {
      onUpdateAudioClip?.(drag.clipId, { startSec: nextStart });
    } else if (drag.type === 'broll' && drag.clipId) {
      onUpdateBrollClip?.(drag.clipId, {
        startSec: nextStart,
        endSec: Number((nextStart + Math.max(0.5, drag.origDur)).toFixed(2)),
      });
    } else if (drag.type === 'caption' && drag.clipId !== undefined) {
      onUpdateCaption?.(Number(drag.clipId), {
        startSec: Number(nextStart.toFixed(1)),
        endSec: Number((nextStart + Math.max(0.3, drag.origDur)).toFixed(1)),
      });
    } else if (drag.type === 'sfx' && drag.clipId && onNudgeCue) {
      const targetCue = sfxCues.find((c) => c.id === drag.clipId);
      if (targetCue) {
        onNudgeCue(drag.clipId, Number((nextStart - targetCue.triggerSec).toFixed(2)));
      }
    }
  };

  const handleMoveEnd = (e: React.PointerEvent<HTMLElement>) => {
    const drag = moveDragRef.current;
    if (!drag) return;
    moveDragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (drag.moved) {
      e.stopPropagation();
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 0);
    }
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Number((ratio * safeDur).toFixed(2)));
    setAddMenuState(null);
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

  const renderAddPopover = () =>
    addMenuState
      ? createPortal(
          <div
            className="fixed inset-0 z-[119]"
            onClick={() => setAddMenuState(null)}
            aria-hidden="true"
          >
            <div
              role="menu"
              onClick={(e) => e.stopPropagation()}
              style={{
                top: `${addMenuState.top}px`,
                left: `${addMenuState.left}px`,
                maxHeight: `${Math.max(120, Math.min(300, (typeof window !== 'undefined' ? window.innerHeight : 800) - addMenuState.top - 12))}px`,
              }}
              className="fixed z-[120] w-[232px] overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-2xl p-1.5 space-y-0.5 text-xs"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAddMenuState(null);
                  fileInputVideoRef.current?.click();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-slate-800 hover:bg-slate-100 font-medium cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <div>
                  <span className="block">Upload video or image</span>
                  <span className="block text-[10px] text-slate-500">Adds next to main reel</span>
                </div>
              </button>
              {onAddBlankScene && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAddMenuState(null);
                    onAddBlankScene(nextVideoAppendSec);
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
                role="menuitem"
                onClick={() => {
                  setAddMenuState(null);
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
                  role="menuitem"
                  onClick={() => {
                    setAddMenuState(null);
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
          </div>,
          document.body
        )
      : null;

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
      {/* Hidden multi-file inputs (append right next to main reel) */}
      <input
        ref={fileInputVideoRef}
        type="file"
        multiple
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length && onAddMediaFiles) {
            onAddMediaFiles(e.target.files, nextVideoAppendSec);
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
            onAddMediaFiles(e.target.files, nextAudioAppendSec);
          }
          e.target.value = '';
        }}
      />
      {renderAddPopover()}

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
              onClick={(e) => openAddMenu('toolbar', e.currentTarget)}
              aria-expanded={addMenuState?.anchor === 'toolbar'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add media
            </button>
          </div>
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
        {/* Track Labels Column with Show/Hide Eye Icons */}
        <div className="w-[118px] sm:w-[138px] shrink-0 border-r border-slate-100 bg-slate-50/70 select-none flex flex-col">
          {/* Ruler spacer */}
          <div className="h-6 border-b border-slate-100 px-2 flex items-center text-[9.5px] font-mono text-slate-400">
            TRACK
          </div>
          {/* V1 */}
          <div
            style={{ height: `${videoTrackPx + 6}px` }}
            className="px-2 border-b border-slate-100 flex items-center justify-between gap-1 text-[10.5px] font-semibold text-slate-700"
          >
            <div className={`flex items-center gap-1.5 min-w-0 ${showV1 ? '' : 'opacity-45'}`}>
              <span className="w-1.5 h-3.5 rounded-full bg-blue-500 shrink-0" />
              <span className="truncate">V1 Scenes</span>
            </div>
            {onToggleTrackVisible && (
              <button
                type="button"
                aria-label={showV1 ? 'Hide V1 Scenes track' : 'Show V1 Scenes track'}
                aria-pressed={!showV1}
                title={showV1 ? 'Hide V1 Scenes' : 'Show V1 Scenes'}
                onClick={() => onToggleTrackVisible('v1')}
                className={`p-1 rounded hover:bg-slate-200/70 shrink-0 cursor-pointer transition-colors ${
                  showV1 ? 'text-slate-500 hover:text-slate-900' : 'text-red-500 hover:text-red-700 bg-red-50'
                }`}
              >
                {showV1 ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              </button>
            )}
          </div>
          {/* V2 */}
          {brollClips.length > 0 && (
            <div
              style={{ height: `${brollTrackPx + 6}px` }}
              className="px-2 border-b border-slate-100 flex items-center justify-between gap-1 text-[10.5px] font-semibold text-slate-700"
            >
              <div className={`flex items-center gap-1.5 min-w-0 ${showV2 ? '' : 'opacity-45'}`}>
                <span className="w-1.5 h-3.5 rounded-full bg-sky-500 shrink-0" />
                <span className="truncate">V2 B-roll</span>
              </div>
              {onToggleTrackVisible && (
                <button
                  type="button"
                  aria-label={showV2 ? 'Hide V2 B-roll track' : 'Show V2 B-roll track'}
                  aria-pressed={!showV2}
                  title={showV2 ? 'Hide V2 B-roll' : 'Show V2 B-roll'}
                  onClick={() => onToggleTrackVisible('v2')}
                  className={`p-1 rounded hover:bg-slate-200/70 shrink-0 cursor-pointer transition-colors ${
                    showV2 ? 'text-slate-500 hover:text-slate-900' : 'text-red-500 hover:text-red-700 bg-red-50'
                  }`}
                >
                  {showV2 ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
              )}
            </div>
          )}
          {/* C1 */}
          <div
            style={{ height: `${captionTrackPx + 6}px` }}
            className="px-2 border-b border-slate-100 flex items-center justify-between gap-1 text-[10.5px] font-semibold text-slate-700"
          >
            <div className={`flex items-center gap-1.5 min-w-0 ${showCaptions ? '' : 'opacity-45'}`}>
              <span className="w-1.5 h-3.5 rounded-full bg-indigo-500 shrink-0" />
              <span className="truncate">C1 Text</span>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              {onAddCaption && (
                <button
                  type="button"
                  onClick={() => {
                    setMainReelSelected(false);
                    setSelectedBrollClipId(null);
                    onSelectVideoClip?.(null);
                    onSelectAudioClip?.(null);
                    onSelectCue?.(null);
                    onAddCaption();
                  }}
                  title="Add caption line"
                  aria-label="Add caption line"
                  className="p-1 rounded hover:bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              )}
              {onToggleCaptions && (
                <button
                  type="button"
                  aria-label={showCaptions ? 'Hide C1 Text track' : 'Show C1 Text track'}
                  aria-pressed={!showCaptions}
                  title={showCaptions ? 'Hide C1 Text' : 'Show C1 Text'}
                  onClick={onToggleCaptions}
                  className={`p-1 rounded hover:bg-slate-200/70 shrink-0 cursor-pointer transition-colors ${
                    showCaptions ? 'text-slate-500 hover:text-slate-900' : 'text-red-500 hover:text-red-700 bg-red-50'
                  }`}
                >
                  {showCaptions ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
              )}
            </div>
          </div>
          {/* A1 */}
          <div
            style={{ height: `${audioTrackPx + 6}px` }}
            className="px-2 border-b border-slate-100 flex items-center justify-between gap-1 text-[10.5px] font-semibold text-slate-700"
          >
            <div className={`flex items-center gap-1.5 min-w-0 ${showA1 ? '' : 'opacity-45'}`}>
              <span className="w-1.5 h-3.5 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">A1 Audio</span>
            </div>
            {onToggleTrackVisible && (
              <button
                type="button"
                aria-label={showA1 ? 'Hide A1 Audio track' : 'Show A1 Audio track'}
                aria-pressed={!showA1}
                title={showA1 ? 'Hide A1 Audio' : 'Show A1 Audio'}
                onClick={() => onToggleTrackVisible('a1')}
                className={`p-1 rounded hover:bg-slate-200/70 shrink-0 cursor-pointer transition-colors ${
                  showA1 ? 'text-slate-500 hover:text-slate-900' : 'text-red-500 hover:text-red-700 bg-red-50'
                }`}
              >
                {showA1 ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              </button>
            )}
          </div>
          {/* A2 */}
          <div
            style={{ height: `${sfxTrackPx + 6}px` }}
            className="px-2 flex items-center justify-between gap-1 text-[10.5px] font-semibold text-slate-700"
          >
            <div className={`flex items-center gap-1.5 min-w-0 ${sfxEnabled ? '' : 'opacity-45'}`}>
              <span className="w-1.5 h-3.5 rounded-full bg-amber-500 shrink-0" />
              <span className="truncate">A2 SFX</span>
            </div>
            {onToggleAllSfx && (
              <button
                type="button"
                aria-label={sfxEnabled ? 'Hide A2 SFX track' : 'Show A2 SFX track'}
                aria-pressed={!sfxEnabled}
                title={sfxEnabled ? 'Hide / mute A2 SFX' : 'Show / enable A2 SFX'}
                onClick={onToggleAllSfx}
                className={`p-1 rounded hover:bg-slate-200/70 shrink-0 cursor-pointer transition-colors ${
                  sfxEnabled ? 'text-slate-500 hover:text-slate-900' : 'text-red-500 hover:text-red-700 bg-red-50'
                }`}
              >
                {sfxEnabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              </button>
            )}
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
              {/* V1: Main Reel + Video / Image / Blank Scene Sequence Track */}
              <div
                style={{ height: `${videoTrackPx + 6}px` }}
                className={`relative border-b border-slate-100 px-1 flex items-center transition-opacity ${
                  showV1 ? '' : 'opacity-40 bg-slate-50/80'
                }`}
              >
                {!showV1 && (
                  <span className="absolute right-2 top-1 text-[9.5px] font-medium text-slate-500 z-30 pointer-events-none">
                    Hidden
                  </span>
                )}
                <div className="relative w-full h-[calc(100%-8px)]">
                  {/* Main Reel clip block — selectable, draggable left/right, and trimmable on both edges */}
                  {(() => {
                    const mainLeftPct = Math.max(0, Math.min(96, (mainReelStartSec / safeDur) * 100));
                    const mainWidthPct = Math.max(
                      4,
                      Math.min(100 - mainLeftPct, (mainReelDurSec / safeDur) * 100)
                    );
                    return (
                      <div
                        style={{
                          left: `${mainLeftPct}%`,
                          width: `${mainWidthPct}%`,
                        }}
                        onPointerDown={(e) =>
                          handleMoveStart(e, 'main', mainReelStartSec, mainReelDurSec)
                        }
                        onPointerMove={handleMoveDrag}
                        onPointerUp={handleMoveEnd}
                        onPointerCancel={handleMoveEnd}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (suppressNextClickRef.current) return;
                          const nextSel = !mainReelSelected;
                          setMainReelSelected(nextSel);
                          setSelectedBrollClipId(null);
                          onSelectVideoClip?.(null);
                          onSelectAudioClip?.(null);
                          onSelectCue?.(null);
                          onSelectCaption?.(null);
                          onSeek(mainReelStartSec);
                        }}
                        title={`Main reel (${formatTimecode(mainReelStartSec)}–${formatTimecode(mainReelEndSec)}) · Click to adjust, drag to move, edges to resize`}
                        className={`group absolute top-0 bottom-0 rounded-lg border transition-all flex items-center px-2.5 gap-2 min-w-0 cursor-grab active:cursor-grabbing touch-none overflow-hidden ${
                          mainReelSelected
                            ? 'bg-gradient-to-r from-blue-100 to-blue-50 border-blue-500 ring-2 ring-blue-600 shadow-md z-20'
                            : 'border-blue-400/70 bg-gradient-to-r from-blue-50 to-slate-50 hover:from-blue-100/70 hover:to-blue-50/70 z-10'
                        }`}
                      >
                        <Film className="w-3.5 h-3.5 text-blue-600 shrink-0 pointer-events-none" />
                        <span className="text-[11px] font-semibold text-slate-800 truncate pointer-events-none">
                          Main reel
                        </span>
                        <span className="text-[9.5px] font-mono tabular-nums text-slate-500 shrink-0 hidden sm:inline pointer-events-none">
                          {formatTimecode(mainReelStartSec)} · {mainReelDurSec.toFixed(1)}s
                        </span>
                        {/* Left/right resize handles on Main reel */}
                        <div
                          role="presentation"
                          title="Drag to trim main reel start"
                          onPointerDown={(e) =>
                            handleTrimStart(e, 'main', 'main', mainReelStartSec, mainReelDurSec, 0, 'left')
                          }
                          onPointerMove={handleTrimMove}
                          onPointerUp={handleTrimEnd}
                          onPointerCancel={handleTrimEnd}
                          className="absolute left-0 top-0 bottom-0 w-2 bg-blue-500/0 hover:bg-blue-500/70 group-hover:bg-blue-400/35 cursor-ew-resize z-20"
                        />
                        <div
                          role="presentation"
                          title="Drag to resize main reel length"
                          onPointerDown={(e) =>
                            handleTrimStart(e, 'main', 'main', mainReelStartSec, mainReelDurSec, 0, 'right')
                          }
                          onPointerMove={handleTrimMove}
                          onPointerUp={handleTrimEnd}
                          onPointerCancel={handleTrimEnd}
                          className="absolute right-0 top-0 bottom-0 w-2 bg-blue-500/0 hover:bg-blue-500/70 group-hover:bg-blue-400/35 cursor-ew-resize z-20"
                        />
                      </div>
                    );
                  })()}

                  {/* Added video / image / blank scene clips */}
                  {videoClips.map((clip) => {
                    const leftPct = Math.max(0, Math.min(97, (clip.startSec / safeDur) * 100));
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
                        onPointerDown={(e) =>
                          handleMoveStart(e, 'video', clip.startSec, clip.durationSec, clip.id)
                        }
                        onPointerMove={handleMoveDrag}
                        onPointerUp={handleMoveEnd}
                        onPointerCancel={handleMoveEnd}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (suppressNextClickRef.current) return;
                          setMainReelSelected(false);
                          setSelectedBrollClipId(null);
                          onSelectVideoClip?.(isSelected ? null : clip.id);
                          onSelectAudioClip?.(null);
                          onSelectCue?.(null);
                          onSelectCaption?.(null);
                          onSeek(clip.startSec);
                        }}
                        title={`${clip.label} · ${formatTimecode(clip.startSec)}–${formatTimecode(clip.startSec + clip.durationSec)} · Drag to move, edges to trim`}
                        className={`group absolute top-0 bottom-0 rounded-md overflow-hidden flex items-center border transition-shadow cursor-grab active:cursor-grabbing touch-none ${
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
                        <div className="relative z-10 flex items-center gap-1 px-2 min-w-0 drop-shadow-xs pointer-events-none">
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
                          onPointerDown={(e) =>
                            handleTrimStart(e, 'video', clip.id, clip.startSec, clip.durationSec, clip.trimInSec || 0, 'left')
                          }
                          onPointerMove={handleTrimMove}
                          onPointerUp={handleTrimEnd}
                          onPointerCancel={handleTrimEnd}
                          className="absolute left-0 top-0 bottom-0 w-2 bg-white/0 hover:bg-blue-400/90 group-hover:bg-white/30 cursor-ew-resize z-20"
                        />
                        <div
                          role="presentation"
                          title="Drag to trim clip end"
                          onPointerDown={(e) =>
                            handleTrimStart(e, 'video', clip.id, clip.startSec, clip.durationSec, clip.trimInSec || 0, 'right')
                          }
                          onPointerMove={handleTrimMove}
                          onPointerUp={handleTrimEnd}
                          onPointerCancel={handleTrimEnd}
                          className="absolute right-0 top-0 bottom-0 w-2 bg-white/0 hover:bg-blue-400/90 group-hover:bg-white/30 cursor-ew-resize z-20"
                        />
                      </div>
                    );
                  })}

                  {/* + button positioned right next to the main reel / end of V1 sequence */}
                  <button
                    type="button"
                    style={{
                      left: `calc(${Math.min(94, (nextVideoAppendSec / safeDur) * 100)}% + 6px)`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      openAddMenu('track', e.currentTarget);
                    }}
                    title="Add video, image, blank scene, audio, or stock media next to main reel"
                    aria-label="Add media next to main reel"
                    aria-expanded={addMenuState?.anchor === 'track'}
                    className="absolute top-0 bottom-0 w-8 rounded-lg bg-slate-900 text-white hover:bg-blue-600 flex items-center justify-center cursor-pointer shadow-xs transition-colors z-20"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* V2: Stock photos & videos / B-roll track (selectable, draggable, trimmable) */}
              {brollClips.length > 0 && (
                <div
                  style={{ height: `${brollTrackPx + 6}px` }}
                  className={`relative border-b border-slate-100 px-1 transition-opacity ${
                    showV2 ? '' : 'opacity-40 bg-slate-50/80'
                  }`}
                >
                  {brollClips.map((clip) => {
                    const clipDur = Math.max(0.5, clip.endSec - clip.startSec);
                    const leftPct = Math.max(0, Math.min(98, (clip.startSec / safeDur) * 100));
                    const widthPct = Math.max(
                      2.5,
                      Math.min(100 - leftPct, (clipDur / safeDur) * 100)
                    );
                    const isSelected = selectedBrollClip?.id === clip.id;
                    return (
                      <div
                        key={clip.id}
                        title={`Stock (${clip.mediaType}): ${clip.keyword} (${formatTimecode(clip.startSec)}–${formatTimecode(clip.endSec)}) · Drag to move, edges to resize`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        onPointerDown={(e) =>
                          handleMoveStart(e, 'broll', clip.startSec, clipDur, clip.id)
                        }
                        onPointerMove={handleMoveDrag}
                        onPointerUp={handleMoveEnd}
                        onPointerCancel={handleMoveEnd}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (suppressNextClickRef.current) return;
                          setMainReelSelected(false);
                          setSelectedBrollClipId(isSelected ? null : clip.id);
                          onSelectVideoClip?.(null);
                          onSelectAudioClip?.(null);
                          onSelectCue?.(null);
                          onSelectCaption?.(null);
                          onSeek(clip.startSec);
                        }}
                        className={`group absolute top-1 bottom-1 rounded-[4px] border text-[9px] font-semibold overflow-hidden px-1.5 text-left cursor-grab active:cursor-grabbing touch-none flex items-center gap-1 ${
                          clip.enabled
                            ? clip.mediaType === 'vector'
                              ? 'bg-indigo-100 border-indigo-400 text-indigo-900 hover:bg-indigo-200'
                              : 'bg-sky-100 border-sky-400 text-sky-900 hover:bg-sky-200'
                            : 'bg-slate-200/70 border-slate-300 text-slate-500 line-through opacity-70'
                        } ${isSelected ? 'ring-2 ring-sky-600 z-20 shadow-sm' : 'z-10'}`}
                      >
                        <Film className="w-2.5 h-2.5 shrink-0 pointer-events-none" />
                        <span className="truncate pointer-events-none">{clip.keyword}</span>
                        <div
                          role="presentation"
                          title="Drag to resize stock clip start"
                          onPointerDown={(e) =>
                            handleTrimStart(e, 'broll', clip.id, clip.startSec, clipDur, 0, 'left')
                          }
                          onPointerMove={handleTrimMove}
                          onPointerUp={handleTrimEnd}
                          onPointerCancel={handleTrimEnd}
                          className="absolute left-0 top-0 bottom-0 w-1.5 bg-sky-500/0 hover:bg-sky-600/80 group-hover:bg-sky-400/35 cursor-ew-resize z-20"
                        />
                        <div
                          role="presentation"
                          title="Drag to resize stock clip end"
                          onPointerDown={(e) =>
                            handleTrimStart(e, 'broll', clip.id, clip.startSec, clipDur, 0, 'right')
                          }
                          onPointerMove={handleTrimMove}
                          onPointerUp={handleTrimEnd}
                          onPointerCancel={handleTrimEnd}
                          className="absolute right-0 top-0 bottom-0 w-1.5 bg-sky-500/0 hover:bg-sky-600/80 group-hover:bg-sky-400/35 cursor-ew-resize z-20"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* C1: Captions track (draggable + trimmable edges) */}
              <div
                style={{ height: `${captionTrackPx + 6}px` }}
                className={`relative border-b border-slate-100 transition-opacity ${
                  showCaptions ? '' : 'opacity-50 bg-slate-50/70'
                }`}
              >
                {showCaptions ? (
                  captions.length > 0 ? (
                    captions.map((seg, idx) => {
                      const segDur = Math.max(0.3, seg.endSec - seg.startSec);
                      const leftPct = Math.max(0, Math.min(99, (seg.startSec / safeDur) * 100));
                      const widthPct = Math.max(
                        2.5,
                        Math.min(100 - leftPct, (segDur / safeDur) * 100)
                      );
                      const isSelected = selectedCaption?.idx === idx;
                      return (
                        <div
                          key={idx}
                          role="button"
                          tabIndex={0}
                          aria-label={`Edit caption ${idx + 1}: ${seg.text}`}
                          aria-pressed={isSelected}
                          title={`${formatTimecode(seg.startSec)}–${formatTimecode(seg.endSec)}: ${seg.text} — Drag to move, edges to resize, click to edit`}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          onPointerDown={(e) =>
                            handleMoveStart(e, 'caption', seg.startSec, segDur, String(idx))
                          }
                          onPointerMove={handleMoveDrag}
                          onPointerUp={handleMoveEnd}
                          onPointerCancel={handleMoveEnd}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressNextClickRef.current) return;
                            setMainReelSelected(false);
                            setSelectedBrollClipId(null);
                            onSelectCaption?.(isSelected ? null : idx);
                            onSelectVideoClip?.(null);
                            onSelectAudioClip?.(null);
                            onSelectCue?.(null);
                            onSeek(seg.startSec);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectCaption?.(isSelected ? null : idx);
                              onSeek(seg.startSec);
                            }
                          }}
                          className={`group absolute top-1 bottom-1 rounded-[4px] border text-[9px] font-medium overflow-hidden px-1.5 flex items-center text-left cursor-grab active:cursor-grabbing touch-none transition-all ${
                            isSelected
                              ? 'bg-indigo-600 border-indigo-700 text-white ring-2 ring-indigo-300 z-20 shadow-xs'
                              : 'bg-indigo-50 border-indigo-300 text-indigo-900 hover:bg-indigo-100 hover:border-indigo-400 z-10'
                          }`}
                        >
                          <span className="truncate pointer-events-none">{seg.text || seg.emphasisWord || `Caption ${idx + 1}`}</span>
                          <div
                            role="presentation"
                            title="Drag to resize caption start"
                            onPointerDown={(e) =>
                              handleTrimStart(e, 'caption', String(idx), seg.startSec, segDur, 0, 'left')
                            }
                            onPointerMove={handleTrimMove}
                            onPointerUp={handleTrimEnd}
                            onPointerCancel={handleTrimEnd}
                            className="absolute left-0 top-0 bottom-0 w-1.5 bg-indigo-500/0 hover:bg-indigo-500/80 group-hover:bg-indigo-400/35 cursor-ew-resize z-20"
                          />
                          <div
                            role="presentation"
                            title="Drag to resize caption end"
                            onPointerDown={(e) =>
                              handleTrimStart(e, 'caption', String(idx), seg.startSec, segDur, 0, 'right')
                            }
                            onPointerMove={handleTrimMove}
                            onPointerUp={handleTrimEnd}
                            onPointerCancel={handleTrimEnd}
                            className="absolute right-0 top-0 bottom-0 w-1.5 bg-indigo-500/0 hover:bg-indigo-500/80 group-hover:bg-indigo-400/35 cursor-ew-resize z-20"
                          />
                        </div>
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
                            setMainReelSelected(false);
                            setSelectedBrollClipId(null);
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
                    Hidden · Click Eye icon to show C1 Text
                  </span>
                )}
              </div>

              {/* A1: Separate Audio Track (Show/Hide, Add audio files, drag, trim, mute, volume, delete) */}
              <div
                style={{ height: `${audioTrackPx + 6}px` }}
                className={`relative border-b border-slate-100 px-1 flex items-center transition-opacity ${
                  showA1 ? '' : 'opacity-40 bg-slate-50/80'
                }`}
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
                  <div className="relative w-full h-[calc(100%-8px)]">
                    {audioClips.map((clip) => {
                      const leftPct = Math.max(0, Math.min(97, (clip.startSec / safeDur) * 100));
                      const widthPct = Math.max(
                        3,
                        Math.min(100 - leftPct, (clip.durationSec / safeDur) * 100)
                      );
                      const isSelected = selectedAudioClip?.id === clip.id;
                      return (
                        <div
                          key={clip.id}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          onPointerDown={(e) =>
                            handleMoveStart(e, 'audio', clip.startSec, clip.durationSec, clip.id)
                          }
                          onPointerMove={handleMoveDrag}
                          onPointerUp={handleMoveEnd}
                          onPointerCancel={handleMoveEnd}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressNextClickRef.current) return;
                            onSelectAudioClip?.(isSelected ? null : clip.id);
                            onSelectVideoClip?.(null);
                            onSelectCue?.(null);
                            onSelectCaption?.(null);
                            onSeek(clip.startSec);
                          }}
                          title={`${clip.label} · ${formatTimecode(clip.startSec)}–${formatTimecode(clip.startSec + clip.durationSec)}${clip.muted ? ' (muted)' : ''} · Drag to move, edges to trim`}
                          className={`group absolute top-0 bottom-0 rounded-md overflow-hidden flex items-center px-2 border cursor-grab active:cursor-grabbing touch-none ${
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
                          <div className="relative z-10 flex items-center gap-1 min-w-0 pointer-events-none">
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
                            onPointerDown={(e) =>
                              handleTrimStart(e, 'audio', clip.id, clip.startSec, clip.durationSec, clip.trimInSec || 0, 'left')
                            }
                            onPointerMove={handleTrimMove}
                            onPointerUp={handleTrimEnd}
                            onPointerCancel={handleTrimEnd}
                            className="absolute left-0 top-0 bottom-0 w-2 bg-white/0 hover:bg-white/60 cursor-ew-resize z-20"
                          />
                          <div
                            role="presentation"
                            title="Drag to trim audio end"
                            onPointerDown={(e) =>
                              handleTrimStart(e, 'audio', clip.id, clip.startSec, clip.durationSec, clip.trimInSec || 0, 'right')
                            }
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
                      style={{
                        left: `calc(${Math.min(94, (nextAudioAppendSec / safeDur) * 100)}% + 6px)`,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputAudioRef.current?.click();
                      }}
                      title="Add another audio clip next to main reel"
                      aria-label="Add audio file"
                      className="absolute top-0 bottom-0 w-7 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 flex items-center justify-center cursor-pointer z-20"
                    >
                      <Plus className="w-3.5 h-3.5" />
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
                        title={`${cue.label} · ${formatTimecode(cue.triggerSec)}${cue.muted ? ' (muted)' : ''} — Drag left/right to move, click to edit`}
                        style={{ left: `${leftPct}%` }}
                        onPointerDown={(e) =>
                          handleMoveStart(e, 'sfx', cue.triggerSec, 0.5, cue.id)
                        }
                        onPointerMove={handleMoveDrag}
                        onPointerUp={handleMoveEnd}
                        onPointerCancel={handleMoveEnd}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (suppressNextClickRef.current) return;
                          setMainReelSelected(false);
                          setSelectedBrollClipId(null);
                          onSeek(cue.triggerSec);
                          onSelectCue?.(isSelected ? null : cue.id);
                          onSelectVideoClip?.(null);
                          onSelectAudioClip?.(null);
                          onSelectCaption?.(null);
                          if (!cue.muted) onAuditionCue?.(cue);
                        }}
                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full border shadow-xs transition-transform cursor-grab active:cursor-grabbing touch-none flex items-center justify-center ${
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

      {/* Inline Selected Main Reel Inspector (adjust Start & Length same as added media) */}
      {mainReelSelected && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-3 my-2 rounded-xl border border-blue-300 bg-blue-50/75 p-2.5 flex flex-wrap items-center gap-2.5 text-[11px]"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-blue-900 shrink-0">
            <Film className="w-3.5 h-3.5 text-blue-600" />
            Main reel
          </span>
          <span className="text-slate-700 font-medium truncate max-w-[180px]" title={mainReelTitle}>
            {mainReelTitle}
          </span>
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Start</span>
            <input
              type="number"
              step={0.5}
              min={0}
              max={600}
              aria-label="Main reel start offset in seconds"
              value={mainReelStartSec}
              onChange={(e) =>
                onUpdateMainReelOffset?.(Math.max(0, Number(e.target.value) || 0))
              }
              className="w-16 px-1.5 py-1 rounded-md border border-blue-200 bg-white font-mono tabular-nums"
            />
            <span className="text-slate-400">s</span>
          </label>
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Len</span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={600}
              aria-label="Main reel length in seconds"
              value={mainReelDurSec}
              onChange={(e) =>
                onUpdateMainReelDuration?.(Math.max(1, Math.min(600, Number(e.target.value) || 1)))
              }
              className="w-16 px-1.5 py-1 rounded-md border border-blue-200 bg-white font-mono tabular-nums"
            />
            <span className="text-slate-400">s</span>
          </label>
          <span className="text-[10.5px] font-mono tabular-nums text-slate-500">
            {formatTimecode(mainReelStartSec)} – {formatTimecode(mainReelEndSec)}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            {mainReelStartSec > 0 && onUpdateMainReelOffset && (
              <button
                type="button"
                onClick={() => onUpdateMainReelOffset(0)}
                className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
              >
                Reset start
              </button>
            )}
            <button
              type="button"
              onClick={() => setMainReelSelected(false)}
              aria-label="Close main reel options"
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Inline Selected Stock / B-roll Clip Inspector (V2) */}
      {selectedBrollClip && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-3 my-2 rounded-xl border border-sky-200 bg-sky-50/75 p-2.5 flex flex-wrap items-center gap-2 text-[11px]"
        >
          <span className="font-semibold text-sky-900 shrink-0">
            V2 Stock ({selectedBrollClip.mediaType})
          </span>
          <span className="text-slate-700 font-medium truncate max-w-[160px]" title={selectedBrollClip.title}>
            {selectedBrollClip.keyword}
          </span>
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Start</span>
            <input
              type="number"
              step={0.5}
              min={0}
              max={600}
              aria-label="Stock clip start time in seconds"
              value={selectedBrollClip.startSec}
              onChange={(e) => {
                const dur = Math.max(0.5, selectedBrollClip.endSec - selectedBrollClip.startSec);
                const nextStart = Math.max(0, Number(e.target.value) || 0);
                onUpdateBrollClip?.(selectedBrollClip.id, {
                  startSec: nextStart,
                  endSec: Number((nextStart + dur).toFixed(2)),
                });
              }}
              className="w-14 px-1.5 py-1 rounded-md border border-sky-200 bg-white font-mono tabular-nums"
            />
          </label>
          <label className="inline-flex items-center gap-1 text-slate-600">
            <span>Len</span>
            <input
              type="number"
              step={0.5}
              min={0.5}
              max={120}
              aria-label="Stock clip length in seconds"
              value={Number(Math.max(0.5, selectedBrollClip.endSec - selectedBrollClip.startSec).toFixed(2))}
              onChange={(e) => {
                const nextLen = Math.max(0.5, Number(e.target.value) || 0.5);
                onUpdateBrollClip?.(selectedBrollClip.id, {
                  endSec: Number((selectedBrollClip.startSec + nextLen).toFixed(2)),
                });
              }}
              className="w-14 px-1.5 py-1 rounded-md border border-sky-200 bg-white font-mono tabular-nums"
            />
          </label>
          <button
            type="button"
            onClick={() =>
              onUpdateBrollClip?.(selectedBrollClip.id, { enabled: !selectedBrollClip.enabled })
            }
            className={`px-2 py-1 rounded-md border font-semibold cursor-pointer ${
              selectedBrollClip.enabled
                ? 'bg-white border-sky-200 text-sky-800 hover:bg-sky-100'
                : 'bg-slate-200 border-slate-300 text-slate-700'
            }`}
          >
            {selectedBrollClip.enabled ? 'Enabled' : 'Disabled'}
          </button>
          <div className="ml-auto flex items-center gap-1">
            {onDeleteBrollClip && (
              <button
                type="button"
                onClick={() => {
                  onDeleteBrollClip(selectedBrollClip.id);
                  setSelectedBrollClipId(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedBrollClipId(null)}
              aria-label="Close stock clip options"
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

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
                {formatTimecode(selectedCaption.seg.startSec)} – {formatTimecode(selectedCaption.seg.endSec)} · {Math.max(0.3, selectedCaption.seg.endSec - selectedCaption.seg.startSec).toFixed(1)}s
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
          <span>Drag clips left/right to move</span>
          <span aria-hidden="true">·</span>
          <span>Drag edges to trim</span>
          <span aria-hidden="true">·</span>
          <span>Click + next to main reel to add media</span>
          <span aria-hidden="true">·</span>
          <span>Click C1 Text to edit captions</span>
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
