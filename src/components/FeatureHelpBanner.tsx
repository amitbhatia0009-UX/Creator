import React, { useEffect, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import {
  FEATURE_GUIDES,
  readDismissedGuides,
  setGuideDismissed,
  type FeatureGuideId,
} from '../lib/featureGuides';

interface FeatureHelpBannerProps {
  guideId: FeatureGuideId;
  compact?: boolean;
  onOpenAllGuides?: (initialId: FeatureGuideId) => void;
}

export function FeatureHelpBanner({
  guideId,
  compact = false,
  onOpenAllGuides,
}: FeatureHelpBannerProps) {
  const guide = FEATURE_GUIDES[guideId];
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissedGuides().has(guideId));

  useEffect(() => {
    setDismissed(readDismissedGuides().has(guideId));
  }, [guideId]);

  if (!guide) return null;

  const handleToggle = (nextDismissed: boolean) => {
    setGuideDismissed(guideId, nextDismissed);
    setDismissed(nextDismissed);
  };

  if (dismissed) {
    return (
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => handleToggle(false)}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-blue-600 transition-colors cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          How to use {guide.title}
        </button>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-blue-200/80 bg-blue-50/60 text-slate-800 ${
        compact ? 'p-3' : 'px-4 py-3.5'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <HelpCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={`${compact ? 'text-xs' : 'text-[13px]'} font-semibold text-slate-900`}>
                How to use: {guide.title}
              </span>
              <span className={`${compact ? 'text-[11px]' : 'text-xs'} text-slate-600`}>
                {guide.summary}
              </span>
            </div>
            <ol className={`list-decimal list-inside space-y-0.5 text-slate-700 ${compact ? 'text-[11px]' : 'text-xs'}`}>
              {guide.steps.map((step, i) => (
                <li key={i} className="leading-snug">
                  {step}
                </li>
              ))}
            </ol>
            {guide.tip && (
              <p className={`${compact ? 'text-[10.5px]' : 'text-[11px]'} text-blue-800 font-medium`}>
                Tip: {guide.tip}
              </p>
            )}
            {onOpenAllGuides && (
              <button
                type="button"
                onClick={() => onOpenAllGuides(guideId)}
                className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer pt-0.5"
              >
                View full help guide
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-label={`Hide ${guide.title} help`}
          onClick={() => handleToggle(true)}
          className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-white/70 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
