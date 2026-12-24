import React, { useRef, useState } from 'react';
import { Mic, Music2, RotateCcw, SlidersHorizontal, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { DEFAULT_MIXER_PREFS, type ReelMixerPrefs } from '../lib/customSfxStore';

interface AudioMixerPanelProps {
  mixerPrefs: ReelMixerPrefs;
  onChange: (patch: Partial<ReelMixerPrefs>) => void;
  theme?: 'dark' | 'light';
  compact?: boolean;
  hasSourceAudio?: boolean;
  hasVoiceover?: boolean;
  sfxEnabled?: boolean;
  onReset?: () => void;
}

interface ChannelConfig {
  key: keyof ReelMixerPrefs;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  fillClass: string;
  textAccentClass: string;
  thumbBorderClass: string;
  defaultLevel: number;
}

const CHANNELS: ChannelConfig[] = [
  {
    key: 'voiceVolume',
    label: 'Voice',
    hint: 'Voiceover & dubbing',
    icon: Mic,
    fillClass: 'bg-blue-500',
    textAccentClass: 'text-blue-500',
    thumbBorderClass: 'border-blue-500',
    defaultLevel: DEFAULT_MIXER_PREFS.voiceVolume,
  },
  {
    key: 'musicVolume',
    label: 'Background music',
    hint: 'Ambient music bed',
    icon: Music2,
    fillClass: 'bg-violet-500',
    textAccentClass: 'text-violet-500',
    thumbBorderClass: 'border-violet-500',
    defaultLevel: DEFAULT_MIXER_PREFS.musicVolume,
  },
  {
    key: 'sfxVolume',
    label: 'SFX',
    hint: 'Risers, whooshes & pops',
    icon: Sparkles,
    fillClass: 'bg-amber-500',
    textAccentClass: 'text-amber-500',
    thumbBorderClass: 'border-amber-500',
    defaultLevel: DEFAULT_MIXER_PREFS.sfxVolume,
  },
  {
    key: 'sourceVolume',
    label: 'Original audio',
    hint: 'Source clip track',
    icon: Volume2,
    fillClass: 'bg-emerald-500',
    textAccentClass: 'text-emerald-500',
    thumbBorderClass: 'border-emerald-500',
    defaultLevel: DEFAULT_MIXER_PREFS.sourceVolume,
  },
];

const MIX_PRESETS: Array<{ id: string; label: string; values: ReelMixerPrefs }> = [
  {
    id: 'balanced',
    label: 'Balanced',
    values: { sourceVolume: 1.0, voiceVolume: 1.0, musicVolume: 0.35, sfxVolume: 0.65 },
  },
  {
    id: 'voice_focus',
    label: 'Voice focus',
    values: { sourceVolume: 0.65, voiceVolume: 1.25, musicVolume: 0.15, sfxVolume: 0.45 },
  },
  {
    id: 'music_bed',
    label: 'Music bed',
    values: { sourceVolume: 0.5, voiceVolume: 0.9, musicVolume: 0.75, sfxVolume: 0.5 },
  },
  {
    id: 'sfx_punch',
    label: 'SFX punch',
    values: { sourceVolume: 0.85, voiceVolume: 1.05, musicVolume: 0.25, sfxVolume: 1.1 },
  },
];

function formatDb(level: number): string {
  if (level <= 0.005) return '-∞ dB';
  const db = 20 * Math.log10(level);
  const sign = db > 0.05 ? '+' : '';
  return `${sign}${db.toFixed(1)} dB`;
}

function isSameMix(a: ReelMixerPrefs, b: ReelMixerPrefs): boolean {
  return (
    Math.abs(a.sourceVolume - b.sourceVolume) < 0.01 &&
    Math.abs(a.voiceVolume - b.voiceVolume) < 0.01 &&
    Math.abs(a.musicVolume - b.musicVolume) < 0.01 &&
    Math.abs(a.sfxVolume - b.sfxVolume) < 0.01
  );
}

export function AudioMixerPanel({
  mixerPrefs,
  onChange,
  theme = 'light',
  compact = false,
  onReset,
}: AudioMixerPanelProps) {
  const isDark = theme === 'dark';
  const [expanded, setExpanded] = useState(!compact);
  const lastNonZeroRef = useRef<Record<keyof ReelMixerPrefs, number>>({
    sourceVolume: mixerPrefs.sourceVolume > 0.01 ? mixerPrefs.sourceVolume : 1.0,
    voiceVolume: mixerPrefs.voiceVolume > 0.01 ? mixerPrefs.voiceVolume : 1.0,
    musicVolume: mixerPrefs.musicVolume > 0.01 ? mixerPrefs.musicVolume : 0.35,
    sfxVolume: mixerPrefs.sfxVolume > 0.01 ? mixerPrefs.sfxVolume : 0.65,
  });

  const handleSliderChange = (key: keyof ReelMixerPrefs, rawPct: number) => {
    const next = Math.max(0, Math.min(1.5, Number((rawPct / 100).toFixed(2))));
    if (next > 0.01) lastNonZeroRef.current[key] = next;
    onChange({ [key]: next });
  };

  const handleToggleMute = (ch: ChannelConfig) => {
    const current = mixerPrefs[ch.key];
    if (current > 0.01) {
      lastNonZeroRef.current[ch.key] = current;
      onChange({ [ch.key]: 0 });
    } else {
      const restore = lastNonZeroRef.current[ch.key] || ch.defaultLevel || 0.7;
      onChange({ [ch.key]: restore });
    }
  };

  const handleReset = () => {
    if (onReset) {
      onReset();
      return;
    }
    onChange({ ...DEFAULT_MIXER_PREFS });
  };

  const isDefault = isSameMix(mixerPrefs, DEFAULT_MIXER_PREFS);
  const containerClass = isDark
    ? 'rounded-xl border border-white/[0.1] bg-slate-900/90 text-slate-100'
    : 'rounded-xl border border-slate-200 bg-white text-slate-900';

  const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
  const trackBg = isDark ? 'bg-white/[0.1]' : 'bg-slate-200/90';
  const unityTick = isDark ? 'bg-white/40' : 'bg-slate-400/80';

  return (
    <div className={containerClass}>
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
          expanded ? (isDark ? 'border-b border-white/[0.08]' : 'border-b border-slate-100') : ''
        }`}
      >
        <button
          type="button"
          onClick={() => compact && setExpanded((prev) => !prev)}
          className={`flex items-center gap-2 min-w-0 text-left ${compact ? 'cursor-pointer' : 'cursor-default'}`}
        >
          <SlidersHorizontal
            className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}
          />
          <span className="text-xs font-semibold truncate">Audio mixer</span>
          {!expanded && (
            <span className={`text-[10.5px] font-mono tabular-nums truncate ${subtleText}`}>
              V {Math.round(mixerPrefs.voiceVolume * 100)}% · M {Math.round(mixerPrefs.musicVolume * 100)}% · S {Math.round(mixerPrefs.sfxVolume * 100)}%
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isDefault && expanded && (
            <button
              type="button"
              onClick={handleReset}
              title="Reset mixer to default levels"
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium rounded-md transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
          {compact && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-md cursor-pointer transition-colors ${
                isDark
                  ? 'bg-white/[0.08] text-slate-200 hover:bg-white/[0.14]'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {expanded ? 'Hide' : 'Adjust'}
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="p-3 space-y-3">
          {/* Quick Balance Presets */}
          <div className="grid grid-cols-4 gap-1">
            {MIX_PRESETS.map((preset) => {
              const active = isSameMix(mixerPrefs, preset.values);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChange({ ...preset.values })}
                  className={`py-1 px-1.5 text-[10.5px] font-semibold rounded-md border transition-colors cursor-pointer truncate ${
                    active
                      ? isDark
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-blue-600 border-blue-600 text-white'
                      : isDark
                        ? 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/[0.1]'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Dedicated Custom Fader Sliders */}
          <div className="space-y-3">
            {CHANNELS.map((ch) => {
              const Icon = ch.icon;
              const value = Math.max(0, Math.min(1.5, mixerPrefs[ch.key]));
              const pct = Math.round(value * 100);
              const fillPct = Math.min(100, (pct / 150) * 100);
              const isMuted = value <= 0.005;

              return (
                <div key={ch.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleToggleMute(ch)}
                        title={isMuted ? `Unmute ${ch.label}` : `Mute ${ch.label}`}
                        aria-label={isMuted ? `Unmute ${ch.label}` : `Mute ${ch.label}`}
                        className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors cursor-pointer border ${
                          isMuted
                            ? isDark
                              ? 'bg-red-500/20 border-red-400/40 text-red-300'
                              : 'bg-red-50 border-red-200 text-red-600'
                            : isDark
                              ? 'bg-white/[0.06] border-white/[0.08] text-slate-200 hover:bg-white/[0.12]'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {isMuted ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Icon className={`w-3.5 h-3.5 ${ch.textAccentClass}`} />
                        )}
                      </button>
                      <div className="min-w-0 leading-tight">
                        <span
                          className={`block text-[11.5px] font-semibold truncate ${
                            isMuted ? subtleText : isDark ? 'text-slate-100' : 'text-slate-800'
                          }`}
                        >
                          {ch.label}
                        </span>
                        {!compact && (
                          <span className={`block text-[10px] truncate ${subtleText}`}>{ch.hint}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 tabular-nums font-mono">
                      <span className={`text-[10px] ${subtleText}`}>{formatDb(value)}</span>
                      <span
                        className={`text-[11px] font-semibold w-9 text-right ${
                          isMuted
                            ? isDark
                              ? 'text-red-300'
                              : 'text-red-600'
                            : isDark
                              ? 'text-slate-100'
                              : 'text-slate-800'
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                  </div>

                  {/* Custom layered fader track with 100% unity notch */}
                  <div
                    className="relative h-5 flex items-center select-none"
                    onDoubleClick={() => handleSliderChange(ch.key, Math.round(ch.defaultLevel * 100))}
                    title="Double-click to reset channel"
                  >
                    <div className={`w-full h-2 rounded-full relative overflow-hidden ${trackBg}`}>
                      <div
                        className={`h-full rounded-full transition-[width] duration-75 ${
                          isMuted ? (isDark ? 'bg-white/15' : 'bg-slate-300') : ch.fillClass
                        }`}
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                    {/* 100% unity reference notch */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1 bottom-1 w-px ${unityTick}`}
                      style={{ left: `${(100 / 150) * 100}%` }}
                    />
                    {/* Visual thumb handle */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 shadow-sm transition-[left] duration-75 ${
                        isMuted ? 'border-slate-400' : ch.thumbBorderClass
                      }`}
                      style={{ left: `${fillPct}%` }}
                    />
                    <input
                      type="range"
                      min={0}
                      max={150}
                      step={5}
                      aria-label={`${ch.label} volume`}
                      value={pct}
                      onChange={(e) => handleSliderChange(ch.key, Number(e.target.value))}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
