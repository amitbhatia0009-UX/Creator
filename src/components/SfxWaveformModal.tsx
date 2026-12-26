import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Play,
  Repeat,
  Square,
  Trash2,
  Upload,
  Volume2,
  Waves,
  X,
} from 'lucide-react';
import {
  getSfxDef,
  getSfxWaveformPeaks,
  isCustomSfxId,
  playSfxAudition,
  SFX_CATEGORY_META,
  SFX_LIBRARY,
  type ReelSfxPrefs,
  type SfxAuditionHandle,
  type SfxCategory,
  type SfxId,
} from '../lib/audioSfx';
import {
  getCustomSfxPeaks,
  playCustomSfxBlob,
  type CustomSfxRecord,
} from '../lib/customSfxStore';

interface SfxWaveformModalProps {
  open: boolean;
  initialSfxId?: string;
  prefs: ReelSfxPrefs;
  customSfxList?: CustomSfxRecord[];
  customSfxBlobs?: Record<string, Blob>;
  onUploadCustomSfx?: (file: File, category: SfxCategory) => Promise<void>;
  onDeleteCustomSfx?: (id: string) => Promise<void>;
  onClose: () => void;
  onUpdatePrefs: (patch: Partial<ReelSfxPrefs>) => void;
  onNotify: (msg: string) => void;
}

const CATEGORY_COLORS: Record<
  SfxCategory | 'custom',
  { activeHex: string; idleHex: string; buttonClass: string }
> = {
  riser: { activeHex: '#D97706', idleHex: '#FCD34D', buttonClass: 'bg-amber-600 hover:bg-amber-700' },
  whoosh: { activeHex: '#2563EB', idleHex: '#93C5FD', buttonClass: 'bg-blue-600 hover:bg-blue-700' },
  pop: { activeHex: '#059669', idleHex: '#6EE7B7', buttonClass: 'bg-emerald-600 hover:bg-emerald-700' },
  custom: { activeHex: '#C026D3', idleHex: '#E879F9', buttonClass: 'bg-fuchsia-600 hover:bg-fuchsia-700' },
};

export function SfxWaveformModal({
  open,
  initialSfxId,
  prefs,
  customSfxList = [],
  customSfxBlobs = {},
  onUploadCustomSfx,
  onDeleteCustomSfx,
  onClose,
  onUpdatePrefs,
  onNotify,
}: SfxWaveformModalProps) {
  const [filterCategory, setFilterCategory] = useState<'all' | SfxCategory | 'custom'>('all');
  const [selectedId, setSelectedId] = useState<string>(initialSfxId ?? prefs.riserId);
  const [assignCategory, setAssignCategory] = useState<SfxCategory>('riser');
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [progress, setProgress] = useState(0);
  const [scrubOffsetSec, setScrubOffsetSec] = useState(0);
  const [customPeaks, setCustomPeaks] = useState<number[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const auditionRef = useRef<SfxAuditionHandle | null>(null);
  const rafRef = useRef<number | null>(null);

  const isSelectedCustom = isCustomSfxId(selectedId);
  const selectedCustomRecord = useMemo(() => {
    if (!isSelectedCustom) return null;
    const rawId = selectedId.replace(/^custom:/, '');
    return customSfxList.find((r) => r.id === rawId) ?? null;
  }, [isSelectedCustom, selectedId, customSfxList]);

  const selectedDef = useMemo(() => {
    if (selectedCustomRecord) {
      return {
        id: `custom:${selectedCustomRecord.id}`,
        category: (selectedCustomRecord.category === 'custom'
          ? 'custom'
          : selectedCustomRecord.category) as SfxCategory | 'custom',
        name: selectedCustomRecord.name,
        description: `Uploaded audio · ${(selectedCustomRecord.sizeBytes / 1024).toFixed(0)} KB`,
        durationSec: Math.max(0.1, selectedCustomRecord.durationSec || 1),
        license: 'Your audio',
      };
    }
    const def = getSfxDef(selectedId);
    return { ...def, category: def.category as SfxCategory | 'custom' };
  }, [selectedCustomRecord, selectedId]);

  // Extract real waveform peaks for built-in or uploaded sound
  useEffect(() => {
    if (!open) return;
    if (selectedCustomRecord) {
      const blob = customSfxBlobs[selectedCustomRecord.id];
      if (!blob) {
        setCustomPeaks(Array.from({ length: 88 }, () => 0.12));
        return;
      }
      let cancelled = false;
      void getCustomSfxPeaks(selectedCustomRecord.id, blob, 88).then((peaks) => {
        if (!cancelled) setCustomPeaks(peaks);
      });
      return () => {
        cancelled = true;
      };
    }
    setCustomPeaks([]);
  }, [open, selectedCustomRecord, customSfxBlobs]);

  const selectedPeaks = useMemo(() => {
    if (selectedCustomRecord) {
      return customPeaks.length > 0 ? customPeaks : Array.from({ length: 88 }, () => 0.12);
    }
    return getSfxWaveformPeaks(selectedId as SfxId, 88);
  }, [selectedCustomRecord, customPeaks, selectedId]);

  const filteredBuiltIns = useMemo(
    () =>
      filterCategory === 'custom'
        ? []
        : filterCategory === 'all'
          ? SFX_LIBRARY
          : SFX_LIBRARY.filter((item) => item.category === filterCategory),
    [filterCategory]
  );

  const filteredCustoms = useMemo(
    () =>
      filterCategory === 'all' || filterCategory === 'custom'
        ? customSfxList
        : customSfxList.filter((item) => item.category === filterCategory),
    [filterCategory, customSfxList]
  );

  const stopPlayback = useCallback((resetProgress = false) => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (auditionRef.current) {
      auditionRef.current.stop();
      auditionRef.current = null;
    }
    setIsPlaying(false);
    if (resetProgress) {
      setProgress(0);
      setScrubOffsetSec(0);
    }
  }, []);

  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setSelectedId(initialSfxId ?? prefs.riserId);
      setFilterCategory('all');
      stopPlayback(true);
    } else if (!open && prevOpenRef.current) {
      stopPlayback(true);
    }
    prevOpenRef.current = open;
    return () => {
      if (open && (auditionRef.current || rafRef.current !== null)) {
        stopPlayback(false);
      }
    };
  }, [open, initialSfxId, prefs.riserId, stopPlayback]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopPlayback(true);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, stopPlayback]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, Math.round(rect.width));
    const height = Math.max(96, Math.round(rect.height));
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const midY = height / 2;
    const padX = 10;
    const usableW = width - padX * 2;
    const count = selectedPeaks.length;
    const step = usableW / count;
    const barW = Math.max(2, step * 0.62);
    const maxAmp = height * 0.41;
    const palette = CATEGORY_COLORS[selectedDef.category];

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, midY);
    ctx.lineTo(width - padX, midY);
    ctx.stroke();

    for (let i = 0; i < count; i += 1) {
      const peak = selectedPeaks[i];
      const x = padX + i * step + (step - barW) / 2;
      const barH = Math.max(4, peak * maxAmp * 2);
      const y = midY - barH / 2;
      const barPos = i / Math.max(1, count - 1);
      ctx.fillStyle = barPos <= progress ? palette.activeHex : palette.idleHex;
      ctx.globalAlpha = barPos <= progress ? 0.95 : 0.65;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, Math.min(3, barW / 2));
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (progress > 0 && progress < 1) {
      const headX = padX + progress * usableW;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(headX, 6);
      ctx.lineTo(headX, height - 6);
      ctx.stroke();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(headX, 6, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [open, selectedPeaks, selectedDef.category, progress]);

  const startAudition = useCallback(
    (id: string, offsetSec = 0, loop = loopEnabled) => {
      stopPlayback(false);
      const onEnded = () => {
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        auditionRef.current = null;
        setIsPlaying(false);
        setProgress(1);
        setScrubOffsetSec(0);
      };

      const startLoop = (handle: SfxAuditionHandle) => {
        auditionRef.current = handle;
        setIsPlaying(true);
        const tick = () => {
          const active = auditionRef.current;
          if (!active) return;
          const elapsed = active.offsetSec + Math.max(0, active.ctx.currentTime - active.startCtxTime);
          const dur = Math.max(0.05, active.durationSec);
          if (active.loop) {
            const p = (elapsed % dur) / dur;
            setProgress(p);
            setScrubOffsetSec(p * dur);
            rafRef.current = window.requestAnimationFrame(tick);
          } else {
            const p = Math.min(1, elapsed / dur);
            setProgress(p);
            setScrubOffsetSec(p < 1 ? elapsed : 0);
            if (p < 1) rafRef.current = window.requestAnimationFrame(tick);
          }
        };
        rafRef.current = window.requestAnimationFrame(tick);
      };

      if (isCustomSfxId(id)) {
        const rawId = id.replace(/^custom:/, '');
        const blob = customSfxBlobs[rawId];
        if (!blob) return;
        void playCustomSfxBlob(rawId, blob, {
          volume: prefs.volume,
          offsetSec,
          loop,
          onEnded,
        }).then((handle) => {
          if (handle) startLoop(handle);
        });
        return;
      }

      const handle = playSfxAudition(id as SfxId, {
        volume: prefs.volume,
        offsetSec,
        loop,
        onEnded,
      });
      if (handle) startLoop(handle);
    },
    [loopEnabled, prefs.volume, stopPlayback, customSfxBlobs]
  );

  const handleCanvasSeek = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padX = 10;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - padX) / Math.max(1, rect.width - padX * 2)));
    const nextOffset = ratio * selectedDef.durationSec;
    setProgress(ratio);
    setScrubOffsetSec(nextOffset);
    startAudition(selectedId, nextOffset, loopEnabled);
  };

  const handleSyncToCategory = (sfxId: string, cat: SfxCategory) => {
    if (cat === 'riser') {
      onUpdatePrefs({ enabled: true, riserEnabled: true, riserId: sfxId });
    } else if (cat === 'whoosh') {
      onUpdatePrefs({ enabled: true, whooshEnabled: true, whooshId: sfxId });
    } else {
      onUpdatePrefs({ enabled: true, popEnabled: true, popId: sfxId });
    }
    onNotify(`${selectedDef.name} synced to ${SFX_CATEGORY_META[cat].label.toLowerCase()}`);
  };

  const isSynced = (sfxId: string): boolean => {
    if (!prefs.enabled) return false;
    return (
      (prefs.riserEnabled && prefs.riserId === sfxId) ||
      (prefs.whooshEnabled && prefs.whooshId === sfxId) ||
      (prefs.popEnabled && prefs.popId === sfxId)
    );
  };

  if (!open) return null;

  const palette = CATEGORY_COLORS[selectedDef.category];
  const currentElapsed = isPlaying ? scrubOffsetSec : progress * selectedDef.durationSec;
  const selectedSynced = isSynced(selectedId);
  const badgeLabel =
    selectedDef.category === 'custom'
      ? 'Custom'
      : SFX_CATEGORY_META[selectedDef.category].shortLabel;
  const badgeClass =
    selectedDef.category === 'custom'
      ? 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200'
      : SFX_CATEGORY_META[selectedDef.category].badgeClass;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
      onClick={() => {
        stopPlayback(true);
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Audio effects waveform preview player"
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Waves className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                SFX waveform preview player
              </h2>
              <p className="text-[11px] text-slate-500">
                Audition royalty-free sounds or upload your own MP3/WAV files before syncing to captions.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onUploadCustomSfx && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setIsUploading(true);
                    try {
                      await onUploadCustomSfx(file, assignCategory);
                    } finally {
                      setIsUploading(false);
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-fuchsia-600 rounded-lg hover:bg-fuchsia-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {isUploading ? 'Uploading...' : 'Upload sound'}
                </button>
              </>
            )}
            <button
              type="button"
              aria-label="Close waveform player"
              onClick={() => {
                stopPlayback(true);
                onClose();
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Waveform Player Stage */}
        <div className="px-5 py-4 bg-slate-50/70 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">{selectedDef.name}</span>
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${badgeClass}`}>
                  {badgeLabel}
                </span>
                <span className="text-[10px] font-medium text-slate-500">{selectedDef.license}</span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{selectedDef.description}</p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-700 bg-white border border-slate-200 rounded-md px-2 py-1 shrink-0">
              {currentElapsed.toFixed(2)}s / {selectedDef.durationSec.toFixed(2)}s
            </span>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-2 shadow-xs">
            <canvas
              ref={canvasRef}
              onClick={handleCanvasSeek}
              title="Click anywhere on the waveform to seek and audition"
              className="w-full h-28 block cursor-pointer"
            />
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono tabular-nums px-2 pt-1">
              <span>0.00s</span>
              <span>Click waveform to seek & audition</span>
              <span>{selectedDef.durationSec.toFixed(2)}s</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isPlaying) stopPlayback(false);
                  else startAudition(selectedId, progress >= 0.98 ? 0 : scrubOffsetSec, loopEnabled);
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer ${palette.buttonClass}`}
              >
                {isPlaying ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play audition
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextLoop = !loopEnabled;
                  setLoopEnabled(nextLoop);
                  if (isPlaying) startAudition(selectedId, scrubOffsetSec, nextLoop);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  loopEnabled
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                Loop
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end min-w-[220px]">
              <div className="flex items-center gap-1.5 w-28">
                <Volume2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <input
                  type="range"
                  aria-label="Audition volume"
                  min={0}
                  max={150}
                  step={5}
                  value={Math.round(prefs.volume * 100)}
                  onChange={(e) =>
                    onUpdatePrefs({ volume: Math.max(0, Math.min(1.5, Number(e.target.value) / 100)) })
                  }
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>

              {selectedDef.category === 'custom' && (
                <select
                  aria-label="Assign slot for custom SFX"
                  value={assignCategory}
                  onChange={(e) => setAssignCategory(e.target.value as SfxCategory)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700"
                >
                  <option value="riser">As Riser</option>
                  <option value="whoosh">As Whoosh</option>
                  <option value="pop">As Pop</option>
                </select>
              )}

              <button
                type="button"
                onClick={() =>
                  handleSyncToCategory(
                    selectedId,
                    selectedDef.category === 'custom' ? assignCategory : selectedDef.category
                  )
                }
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedSynced
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {selectedSynced ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Synced
                  </>
                ) : (
                  'Sync to captions'
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Filter bar */}
        <div className="px-5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: `All (${SFX_LIBRARY.length + customSfxList.length})` },
                { id: 'custom', label: `My uploads (${customSfxList.length})` },
                { id: 'riser', label: 'Risers' },
                { id: 'whoosh', label: 'Whooshes' },
                { id: 'pop', label: 'Pops' },
              ] as Array<{ id: 'all' | SfxCategory | 'custom'; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterCategory(tab.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filterCategory === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-5 py-3 overflow-y-auto studio-scroll space-y-1.5 flex-1">
          {filteredCustoms.map((item) => {
            const fullId = `custom:${item.id}`;
            const isSelected = selectedId === fullId;
            const synced = isSynced(fullId);
            return (
              <div
                key={fullId}
                onClick={() => {
                  setSelectedId(fullId);
                  setProgress(0);
                  setScrubOffsetSec(0);
                  startAudition(fullId, 0, loopEnabled);
                }}
                className={`flex items-center gap-3 p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-fuchsia-500 bg-fuchsia-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  aria-label={`Audition ${item.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isSelected && isPlaying) stopPlayback(false);
                    else {
                      setSelectedId(fullId);
                      setProgress(0);
                      setScrubOffsetSec(0);
                      startAudition(fullId, 0, loopEnabled);
                    }
                  }}
                  className="w-8 h-8 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-700 text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  {isSelected && isPlaying ? (
                    <Square className="w-3 h-3 fill-current" />
                  ) : (
                    <Play className="w-3 h-3 fill-current ml-0.5" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">{item.name}</span>
                    <span className="px-1.5 py-0.5 rounded border text-[9.5px] font-semibold bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 shrink-0">
                      Uploaded
                    </span>
                    {synced && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 shrink-0">
                        <Check className="w-3 h-3" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {(item.sizeBytes / 1024).toFixed(0)} KB · Click to preview waveform
                  </p>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 w-10 text-right shrink-0">
                  {item.durationSec.toFixed(2)}s
                </span>
                {onDeleteCustomSfx && (
                  <button
                    type="button"
                    aria-label={`Delete ${item.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteCustomSfx(item.id);
                      if (selectedId === fullId) setSelectedId(SFX_LIBRARY[0].id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}

          {filteredBuiltIns.map((item) => {
            const isSelected = selectedId === item.id;
            const synced = isSynced(item.id);
            const itemMeta = SFX_CATEGORY_META[item.category];
            const itemColor = CATEGORY_COLORS[item.category];
            const miniPeaks = getSfxWaveformPeaks(item.id, 30);
            return (
              <div
                key={item.id}
                onClick={() => {
                  setSelectedId(item.id);
                  setProgress(0);
                  setScrubOffsetSec(0);
                  startAudition(item.id, 0, loopEnabled);
                }}
                className={`flex items-center gap-3 p-2.5 rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  aria-label={`Audition ${item.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isSelected && isPlaying) stopPlayback(false);
                    else {
                      setSelectedId(item.id);
                      setProgress(0);
                      setScrubOffsetSec(0);
                      startAudition(item.id, 0, loopEnabled);
                    }
                  }}
                  className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-blue-600 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  {isSelected && isPlaying ? (
                    <Square className="w-3 h-3 fill-current" />
                  ) : (
                    <Play className="w-3 h-3 fill-current ml-0.5" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">{item.name}</span>
                    <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold shrink-0 ${itemMeta.badgeClass}`}>
                      {itemMeta.shortLabel}
                    </span>
                    {synced && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 shrink-0">
                        <Check className="w-3 h-3" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">{item.description}</p>
                </div>
                <svg viewBox="0 0 90 28" className="w-20 h-7 shrink-0 hidden sm:block" aria-hidden="true">
                  {miniPeaks.map((amp, idx) => {
                    const h = Math.max(2, amp * 24);
                    return (
                      <rect
                        key={idx}
                        x={idx * 3}
                        y={(28 - h) / 2}
                        width={2}
                        height={h}
                        rx={1}
                        fill={isSelected ? itemColor.activeHex : itemColor.idleHex}
                        opacity={isSelected ? 0.95 : 0.72}
                      />
                    );
                  })}
                </svg>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 w-10 text-right shrink-0">
                  {item.durationSec.toFixed(2)}s
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
