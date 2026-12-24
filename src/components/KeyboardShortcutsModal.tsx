import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutItem {
  keys: string[];
  label: string;
  description?: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

const MOD_KEY = isMac ? '⌘' : 'Ctrl';

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Playback',
    items: [
      { keys: ['Space', 'K'], label: 'Play / pause preview' },
      { keys: ['←'], label: 'Seek back 1s' },
      { keys: ['→'], label: 'Seek forward 1s' },
      { keys: ['J'], label: 'Seek back 5s' },
      { keys: ['L'], label: 'Seek forward 5s' },
      { keys: ['Home'], label: 'Jump to start' },
      { keys: ['End'], label: 'Jump to end' },
    ],
  },
  {
    title: 'Trimming',
    items: [
      { keys: ['I'], label: 'Set trim In point at playhead' },
      { keys: ['O'], label: 'Set trim Out point at playhead' },
      { keys: ['['], label: 'Shorten clip duration by 1s' },
      { keys: [']'], label: 'Extend clip duration by 1s' },
      { keys: ['Shift', '['], label: 'Shorten clip duration by 5s' },
      { keys: ['Shift', ']'], label: 'Extend clip duration by 5s' },
    ],
  },
  {
    title: 'Undo & redo',
    items: [
      { keys: [MOD_KEY, 'Z'], label: 'Undo last edit', description: 'Trims, captions, style, and AI edits' },
      { keys: [MOD_KEY, 'Shift', 'Z'], label: 'Redo last undone edit' },
      ...(isMac ? [] : [{ keys: ['Ctrl', 'Y'], label: 'Redo (alternate)' }]),
    ],
  },
  {
    title: 'Timeline & studio view',
    items: [
      { keys: ['T'], label: 'Hide / show timeline' },
      { keys: ['M'], label: 'Enable / disable all audio SFX' },
      { keys: ['C'], label: 'Toggle captions overlay' },
      { keys: ['G'], label: 'Toggle platform safe guides' },
      { keys: ['?'], label: 'Open keyboard shortcuts' },
      { keys: ['Esc'], label: 'Close modal or deselect SFX pin' },
    ],
  },
];

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

export function KeyboardShortcutsModal({
  open,
  onClose,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}: KeyboardShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Keyboard className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 id="keyboard-shortcuts-title" className="text-base font-bold text-slate-900">
                Keyboard shortcuts
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hotkeys pause automatically while typing in text fields.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto studio-scroll grid grid-cols-1 md:grid-cols-2 gap-6">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {group.title}
              </h3>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white overflow-hidden">
                {group.items.map((item) => (
                  <li
                    key={`${group.title}-${item.label}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-slate-800 block">{item.label}</span>
                      {item.description && (
                        <span className="text-[10.5px] text-slate-400 block">{item.description}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((key, idx) => (
                        <React.Fragment key={`${item.label}-${key}-${idx}`}>
                          {idx > 0 && item.keys.length === 2 && (item.keys[0] === 'Space' && item.keys[1] === 'K') ? (
                            <span className="text-[10px] text-slate-400">/</span>
                          ) : idx > 0 ? (
                            <span className="text-[10px] text-slate-400">+</span>
                          ) : null}
                          <kbd className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-md border border-slate-200 border-b-2 bg-slate-50 font-mono text-[10.5px] font-semibold text-slate-700 shadow-[0_1px_0_rgba(15,23,42,0.06)]">
                            {key}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {onUndo && (
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Undo ({MOD_KEY}+Z)
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Redo ({MOD_KEY}+Shift+Z)
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
