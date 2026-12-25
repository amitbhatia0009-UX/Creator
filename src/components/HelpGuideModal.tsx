import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, RotateCcw, Search, X } from 'lucide-react';
import {
  FEATURE_GUIDE_LIST,
  resetAllDismissedGuides,
  type FeatureGuideId,
} from '../lib/featureGuides';

interface HelpGuideModalProps {
  open: boolean;
  initialGuideId?: FeatureGuideId;
  onClose: () => void;
  onResetTips?: () => void;
}

const CATEGORIES = ['All', 'Workspace', 'Studio tabs', 'Timeline & Resize', 'Audio & AI'] as const;

export function HelpGuideModal({
  open,
  initialGuideId,
  onClose,
  onResetTips,
}: HelpGuideModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [selectedId, setSelectedId] = useState<FeatureGuideId>(initialGuideId || 'view_studio');

  useEffect(() => {
    if (open && initialGuideId) setSelectedId(initialGuideId);
  }, [open, initialGuideId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FEATURE_GUIDE_LIST.filter((g) => {
      if (category !== 'All' && g.category !== category) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.summary.toLowerCase().includes(q) ||
        g.steps.some((s) => s.toLowerCase().includes(q)) ||
        (g.tip || '').toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const activeGuide =
    filtered.find((g) => g.id === selectedId) ??
    FEATURE_GUIDE_LIST.find((g) => g.id === selectedId) ??
    filtered[0] ??
    FEATURE_GUIDE_LIST[0];

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Help guide"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[86vh] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">How to use Reel Creator</h2>
              <p className="text-xs text-slate-500 truncate">
                Step-by-step instructions for every feature in the workspace.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                resetAllDismissedGuides();
                onResetTips?.();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Show all tips again
            </button>
            <button
              type="button"
              aria-label="Close help guide"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 min-h-0 flex-1">
          {/* Left guide list */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col min-h-0 bg-slate-50/50">
            <div className="p-3 space-y-2 border-b border-slate-200/80">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search features (e.g. dub, WAV, SFX)..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                      category === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto p-2 space-y-1 max-h-52 md:max-h-none flex-1">
              {filtered.length === 0 ? (
                <p className="text-xs text-slate-500 p-3">No matching features found.</p>
              ) : (
                filtered.map((item) => {
                  const active = activeGuide?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-800 hover:bg-white'
                      }`}
                    >
                      <span className="block text-xs font-semibold truncate">{item.title}</span>
                      <span
                        className={`block text-[10.5px] truncate mt-0.5 ${
                          active ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {item.category}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right active guide detail */}
          <div className="md:col-span-7 p-6 overflow-y-auto space-y-4">
            {activeGuide && (
              <>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">
                    {activeGuide.category}
                  </span>
                  <h3 className="text-xl font-bold text-slate-900 mt-1">{activeGuide.title}</h3>
                  <p className="text-sm text-slate-600 mt-1">{activeGuide.summary}</p>
                </div>

                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Step-by-step
                  </h4>
                  <ol className="space-y-2.5">
                    {activeGuide.steps.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70"
                      >
                        <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-sm text-slate-800 leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {activeGuide.tip && (
                  <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 text-xs text-amber-900 leading-relaxed">
                    <span className="font-semibold">Pro tip: </span>
                    {activeGuide.tip}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
