import React, { useMemo, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Film,
  GripHorizontal,
  Play,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CaptionSegment } from '../types';
import { SFX_CATEGORY_META, type SfxCue } from '../lib/audioSfx';
import type { BrollClip } from '../lib/brollStore';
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
  captions: CaptionSegment[];
  sfxCues: SfxCue[];
  sfxEnabled: boolean;
  brollClips?: BrollClip[];
  selectedCueId?: string | null;
  sfxOptions?: TimelineSfxOption[];
  onSeek: (sec: number) => void;
  onSelectCue?: (cueId: string | null) => void;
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
}

const PIN_COLOR: Record<SfxCue['category'], string> = {
  riser: 'bg-amber-500 border-amber-700',
  whoosh: 'bg-blue-500 border-blue-700',
  pop: 'bg-emerald-500 border-emerald-700',
};

export function StudioTimeline({
  startSec,
  durationSec,
  currentTimeSec,
  captions,
  sfxCues,
  sfxEnabled,
  brollClips = [],
  selectedCueId = null,
  sfxOptions = [],
  onSeek,
  onSelectCue,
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
}: StudioTimelineProps) {
  const safeDur = Math.max(1, durationSec || 30);
  const clampedScale = Math.max(0.75, Math.min(2.6, Number(heightScale) || 1));
  const playheadPct = Math.max(0, Math.min(100, (currentTimeSec / safeDur) * 100));
  const dragStartRef = useRef<{ y: number; scale: number } | null>(null);

  const trimHeightPx = Math.round(16 * clampedScale);
  const brollHeightPx = Math.round(20 * clampedScale);
  const captionHeightPx = Math.round(20 * clampedScale);
  const sfxHeightPx = Math.round(22 * clampedScale);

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
      // ignore if capture already released
    }
  };

  const selectedCue = useMemo(
    () => (selectedCueId ? sfxCues.find((c) => c.id === selectedCueId) ?? null : null),
    [selectedCueId, sfxCues]
  );

  const ticks = useMemo(() => {
    const count = safeDur <= 20 ? 4 : safeDur <= 60 ? 5 : 6;
    const out: number[] = [];
    for (let i = 0; i <= count; i += 1) {
      out.push(Math.round((safeDur * i) / count));
    }
    return out;
  }, [safeDur]);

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

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Number((ratio * safeDur).toFixed(2)));
  };

  if (isHidden) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] min-w-0">
          <span className="font-semibold text-slate-800">Timeline</span>
          <span className="font-mono tabular-nums text-slate-500 truncate">
            {formatTimecode(currentTimeSec)} / {formatTimecode(safeDur)}
          </span>
        </div>
        {onToggleHide && (
          <button
            type="button"
            onClick={onToggleHide}
            aria-label="Show timeline"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 cursor-pointer shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            Show timeline
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-800">Timeline</span>
          <span className="font-mono tabular-nums text-slate-500 hidden sm:inline">
            Trim {formatTimecode(startSec)} – {formatTimecode(startSec + safeDur)} ({formatTimecode(safeDur)})
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {onToggleAllSfx && (
            <button
              type="button"
              onClick={onToggleAllSfx}
              aria-pressed={sfxEnabled}
              aria-label={sfxEnabled ? 'Disable all audio SFX' : 'Enable all audio SFX'}
              title={sfxEnabled ? 'Disable all audio SFX sounds' : 'Enable all audio SFX sounds'}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold rounded-md border transition-colors cursor-pointer ${
                sfxEnabled
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {sfxEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              {sfxEnabled ? 'SFX On' : 'SFX Off'}
            </button>
          )}
          {onChangeHeightScale && (
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-slate-100 border border-slate-200/80" role="group" aria-label="Timeline height presets">
              {[
                { label: 'S', title: 'Compact timeline', value: 0.85 },
                { label: 'M', title: 'Default timeline', value: 1 },
                { label: 'L', title: 'Tall timeline', value: 1.7 },
              ].map((preset) => {
                const active = Math.abs(clampedScale - preset.value) < 0.12;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.title}
                    onClick={() => onChangeHeightScale(preset.value)}
                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}
          {onToggleHide && (
            <button
              type="button"
              onClick={onToggleHide}
              aria-label="Hide timeline"
              title="Hide timeline"
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            >
              <EyeOff className="w-3 h-3" />
              Hide
            </button>
          )}
        </div>
      </div>

      {/* Time ruler */}
      <div className="flex items-center justify-between text-[9.5px] font-mono tabular-nums text-slate-400 px-0.5">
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
        className="relative space-y-1.5 select-none cursor-pointer py-1"
      >
        {/* Trim bar track */}
        <div
          style={{ height: `${trimHeightPx}px` }}
          className="relative rounded-md bg-slate-100 border border-slate-200/80 overflow-hidden"
        >
          <div className="absolute inset-0 bg-slate-900/85" />
          <span className="relative z-10 flex items-center justify-between px-1.5 h-full text-[9px] font-mono text-white/90">
            <span>{formatTimecode(startSec)}</span>
            <span>VIDEO / AUDIO</span>
            <span>{formatTimecode(startSec + safeDur)}</span>
          </span>
        </div>

        {/* B-roll cutaway track */}
        {brollClips.length > 0 && (
          <div
            style={{ height: `${brollHeightPx}px` }}
            className="relative rounded-md bg-slate-100 border border-slate-200/80 overflow-hidden"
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
                  className={`absolute top-0.5 bottom-0.5 rounded-[3px] border text-[8.5px] font-semibold truncate px-1 text-left cursor-pointer flex items-center gap-0.5 ${
                    clip.enabled
                      ? clip.mediaType === 'vector'
                        ? 'bg-indigo-100 border-indigo-400 text-indigo-900 hover:bg-indigo-200'
                        : 'bg-teal-100 border-teal-400 text-teal-900 hover:bg-teal-200'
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

        {/* Captions track */}
        <div
          style={{ height: `${captionHeightPx}px` }}
          className="relative rounded-md bg-slate-100 border border-slate-200/80 overflow-hidden"
        >
          {captions.map((seg, idx) => {
            const leftPct = Math.max(0, Math.min(100, (seg.startSec / safeDur) * 100));
            const widthPct = Math.max(
              2,
              Math.min(100 - leftPct, ((Math.max(seg.startSec + 0.3, seg.endSec) - seg.startSec) / safeDur) * 100)
            );
            return (
              <div
                key={idx}
                title={`${formatTimecode(seg.startSec)}: ${seg.text}`}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className="absolute top-0.5 bottom-0.5 rounded-[3px] bg-blue-100 border border-blue-300 text-[8.5px] font-medium text-blue-900 truncate px-1 flex items-center"
              >
                {seg.emphasisWord || seg.text}
              </div>
            );
          })}
          {captions.length === 0 && (
            <span className="text-[9px] text-slate-400 px-1.5 flex items-center h-full">No captions</span>
          )}
        </div>

        {/* SFX Markers track (click any marker to select, change, nudge, mute, or delete) */}
        <div
          style={{ height: `${sfxHeightPx}px` }}
          className="relative rounded-md bg-slate-100 border border-slate-200/80"
        >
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
            <span className="text-[9px] text-slate-400 px-1.5 flex items-center h-full">
              No SFX markers
            </span>
          ) : (
            <div className="flex items-center justify-between px-1.5 h-full">
              <span className="text-[9px] text-slate-400">All audio SFX disabled</span>
              {onToggleAllSfx && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleAllSfx();
                  }}
                  className="text-[9px] font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  Enable all SFX
                </button>
              )}
            </div>
          )}
        </div>

        {/* Live playhead */}
        <div
          style={{ left: `${playheadPct}%` }}
          className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-red-500 -translate-x-1/2 z-20"
        >
          <div className="w-2 h-2 rounded-full bg-red-500 -ml-[3px] -mt-0.5" />
        </div>
      </div>

      {/* Selected SFX Effect Editor Bar */}
      {selectedCue && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-2.5 space-y-2">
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

      {/* Compact legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> Riser
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> Whoosh
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Pop
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-fuchsia-500 inline-block" /> Custom SFX
          </span>
          {brollClips.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-teal-400 inline-block" /> B-roll
            </span>
          )}
        </div>
        {sfxEnabled && sfxCues.length > 0 && !selectedCue && (
          <span className="text-slate-400">Click any SFX pin to change or delete</span>
        )}
      </div>

      {/* Drag handle to resize timeline height */}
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
          className="-mx-3 -mb-3 mt-1 py-1 rounded-b-xl border-t border-slate-100 hover:bg-slate-50 flex items-center justify-center text-slate-300 hover:text-slate-500 cursor-ns-resize touch-none select-none transition-colors"
        >
          <GripHorizontal className="w-4 h-3" />
        </div>
      )}
    </div>
  );
}
