import React, { useMemo } from 'react';
import { VolumeX } from 'lucide-react';
import type { CaptionSegment } from '../types';
import type { SfxCue } from '../lib/audioSfx';
import { formatTimecode } from '../lib/validation';

interface StudioTimelineProps {
  startSec: number;
  durationSec: number;
  currentTimeSec: number;
  captions: CaptionSegment[];
  sfxCues: SfxCue[];
  sfxEnabled: boolean;
  onSeek: (sec: number) => void;
  onAuditionCue?: (cue: SfxCue) => void;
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
  onSeek,
  onAuditionCue,
}: StudioTimelineProps) {
  const safeDur = Math.max(1, durationSec || 30);
  const playheadPct = Math.max(0, Math.min(100, (currentTimeSec / safeDur) * 100));

  const ticks = useMemo(() => {
    const count = safeDur <= 20 ? 4 : safeDur <= 60 ? 5 : 6;
    const out: number[] = [];
    for (let i = 0; i <= count; i += 1) {
      out.push(Math.round((safeDur * i) / count));
    }
    return out;
  }, [safeDur]);

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Number((ratio * safeDur).toFixed(2)));
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-slate-800">Timeline</span>
        <span className="font-mono tabular-nums text-slate-500">
          Trim {formatTimecode(startSec)} – {formatTimecode(startSec + safeDur)} ({formatTimecode(safeDur)})
        </span>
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
        <div className="relative h-3.5 rounded-md bg-slate-100 border border-slate-200/80 overflow-hidden">
          <div className="absolute inset-0 bg-slate-900/85" />
          <span className="relative z-10 flex items-center justify-between px-1.5 h-full text-[9px] font-mono text-white/90">
            <span>{formatTimecode(startSec)}</span>
            <span>VIDEO / AUDIO</span>
            <span>{formatTimecode(startSec + safeDur)}</span>
          </span>
        </div>

        {/* Captions track */}
        <div className="relative h-4 rounded-md bg-slate-100 border border-slate-200/80 overflow-hidden">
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
                className="absolute top-0.5 bottom-0.5 rounded-[3px] bg-blue-100 border border-blue-300 text-[8.5px] font-medium text-blue-900 truncate px-1 leading-[12px]"
              >
                {seg.emphasisWord || seg.text}
              </div>
            );
          })}
          {captions.length === 0 && (
            <span className="text-[9px] text-slate-400 px-1.5 leading-4">No captions</span>
          )}
        </div>

        {/* SFX Markers track */}
        <div className="relative h-4 rounded-md bg-slate-100 border border-slate-200/80">
          {sfxEnabled && sfxCues.length > 0 ? (
            sfxCues.map((cue) => {
              const leftPct = Math.max(1, Math.min(99, (cue.triggerSec / safeDur) * 100));
              return (
                <button
                  key={cue.id}
                  type="button"
                  title={`${cue.label} · ${formatTimecode(cue.triggerSec)}${cue.muted ? ' (muted)' : ''}`}
                  style={{ left: `${leftPct}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(cue.triggerSec);
                    if (!cue.muted) onAuditionCue?.(cue);
                  }}
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border shadow-xs transition-transform hover:scale-125 cursor-pointer flex items-center justify-center ${
                    cue.muted
                      ? 'bg-slate-300 border-slate-400 opacity-60'
                      : cue.isCustom
                        ? 'bg-fuchsia-500 border-fuchsia-700'
                        : PIN_COLOR[cue.category]
                  }`}
                >
                  {cue.muted && <VolumeX className="w-1.5 h-1.5 text-slate-700" />}
                </button>
              );
            })
          ) : (
            <span className="text-[9px] text-slate-400 px-1.5 leading-4">
              {sfxEnabled ? 'No SFX markers' : 'SFX muted'}
            </span>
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

      {/* Compact legend */}
      <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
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
      </div>
    </div>
  );
}
