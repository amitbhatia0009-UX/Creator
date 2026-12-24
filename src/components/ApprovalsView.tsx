import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, RotateCcw, Send, Trash2 } from 'lucide-react';
import {
  PLATFORM_META,
  STATUS_META,
  type ReelRecord,
  type SocialPlatform,
} from '../types';
import { formatTimecode } from '../lib/validation';
import { ReelCanvasPreview } from './ReelCanvasPreview';

interface ApprovalsViewProps {
  reels: ReelRecord[];
  initialFocusId?: string | null;
  onApproveReel: (
    reelId: string,
    platforms: SocialPlatform[],
    reviewNote: string,
    publishNow: boolean,
    scheduledDate?: string,
    scheduledTime?: string
  ) => Promise<void> | void;
  onReturnToDraft: (reelId: string, reviewNote: string) => Promise<void> | void;
  onDeleteReel: (reelId: string) => Promise<void> | void;
  onEditInStudio: (reelId: string) => void;
}

export function ApprovalsView({
  reels,
  initialFocusId,
  onApproveReel,
  onReturnToDraft,
  onDeleteReel,
  onEditInStudio,
}: ApprovalsViewProps) {
  const [filter, setFilter] = useState<'pending_approval' | 'approved' | 'published'>('pending_approval');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [consentById, setConsentById] = useState<Record<string, boolean>>({});
  const [platformsById, setPlatformsById] = useState<Record<string, SocialPlatform[]>>({});
  const [dateById, setDateById] = useState<Record<string, string>>({});
  const [timeById, setTimeById] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  const items = useMemo(() => {
    if (initialFocusId) {
      const target = reels.find((r) => r.id === initialFocusId);
      if (target && target.status !== filter && filter === 'pending_approval') {
        return reels.filter((r) => r.id === initialFocusId || r.status === 'pending_approval');
      }
    }
    return reels.filter((r) => r.status === filter);
  }, [reels, filter, initialFocusId]);

  const counts = useMemo(
    () => ({
      pending: reels.filter((r) => r.status === 'pending_approval').length,
      approved: reels.filter((r) => r.status === 'approved').length,
      published: reels.filter((r) => r.status === 'published').length,
    }),
    [reels]
  );

  const togglePlatform = (reel: ReelRecord, platform: SocialPlatform) => {
    const current = platformsById[reel.id] ?? reel.platforms;
    const exists = current.includes(platform);
    const next = exists ? current.filter((p) => p !== platform) : [...current, platform].slice(0, 7);
    if (next.length === 0) return;
    setPlatformsById((prev) => ({ ...prev, [reel.id]: next }));
  };

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 3000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            Approvals
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Every reel waits here until you review the final cut, confirm platforms, and explicitly authorize upload.
          </p>
        </div>
        {feedback && (
          <p className="text-sm font-semibold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            {feedback}
          </p>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        {(
          [
            { id: 'pending_approval', label: `Pending (${counts.pending})` },
            { id: 'approved', label: `Approved (${counts.approved})` },
            { id: 'published', label: `Published (${counts.published})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Approval Queue Cards */}
      {items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <CheckCircle2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">
            {filter === 'pending_approval'
              ? 'Nothing waiting for approval'
              : filter === 'approved'
                ? 'No approved reels queued yet'
                : 'No published reels yet'}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {filter === 'pending_approval'
              ? 'Send any draft reel from the Studio to review and authorize it here.'
              : 'Approved and published reels will appear here with full upload history.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {items.map((reel) => {
            const selectedPlatforms = platformsById[reel.id] ?? reel.platforms;
            const consented = consentById[reel.id] ?? false;
            const note = notesById[reel.id] ?? reel.reviewNote ?? '';
            const scheduledDate = dateById[reel.id] ?? reel.scheduledDate;
            const scheduledTime = timeById[reel.id] ?? reel.scheduledTime;
            const statusMeta = STATUS_META[reel.status];

            return (
              <article
                key={reel.id}
                className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="lg:col-span-4 screening-stage p-6 flex items-center justify-center">
                  <ReelCanvasPreview reel={reel} compact variant="dark" />
                </div>

                <div className="lg:col-span-8 p-6 sm:p-7 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className={`${statusMeta.textClass} font-semibold`}>{statusMeta.label}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{reel.scheduledDate} at {reel.scheduledTime}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatTimecode(reel.durationSec)}</span>
                      </div>
                      <h2 className="text-xl font-bold text-slate-900 mt-1.5">{reel.title}</h2>
                    </div>
                    {reel.status !== 'published' && (
                      <button
                        type="button"
                        onClick={() => onEditInStudio(reel.id)}
                        className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        Edit captions in studio
                      </button>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{reel.description}</p>

                  <div className="text-xs text-slate-500 border-t border-slate-100 pt-4">
                    Caption style: {reel.captionStyle.fontFamily.split(',')[0].replace(/"/g, '')} ·{' '}
                    <span className="font-mono tabular-nums">{reel.captionStyle.fontSize}px</span> ·{' '}
                    {reel.captionStyle.placement} placement · {reel.captions.length} timed lines
                  </div>

                  {/* Platform Authorization Checklist */}
                  <div>
                    <span className="block text-xs font-semibold text-slate-800 mb-2">
                      Allowed social media platforms
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(Object.keys(PLATFORM_META) as SocialPlatform[]).map((p) => {
                        const checked = selectedPlatforms.includes(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            disabled={reel.status === 'published'}
                            onClick={() => togglePlatform(reel, p)}
                            className={`flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                              checked
                                ? 'border-blue-600 bg-blue-50/40 text-blue-700'
                                : 'border-slate-200 text-slate-600 hover:border-slate-300'
                            } ${reel.status === 'published' ? 'opacity-70 cursor-default' : 'cursor-pointer'}`}
                          >
                            <span>{PLATFORM_META[p].label.split(' ')[0]}</span>
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {reel.status !== 'published' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block">
                          <span className="text-xs font-medium text-slate-600">Scheduled upload date</span>
                          <input
                            type="date"
                            value={scheduledDate}
                            onChange={(e) =>
                              setDateById((prev) => ({ ...prev, [reel.id]: e.target.value }))
                            }
                            className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium text-slate-600">Scheduled upload time</span>
                          <input
                            type="time"
                            value={scheduledTime}
                            onChange={(e) =>
                              setTimeById((prev) => ({ ...prev, [reel.id]: e.target.value }))
                            }
                            className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900"
                          />
                        </label>
                      </div>
                      <label className="block">
                        <span className="text-xs font-medium text-slate-600">Review note (optional)</span>
                        <input
                          type="text"
                          value={note}
                          onChange={(e) =>
                            setNotesById((prev) => ({
                              ...prev,
                              [reel.id]: e.target.value.slice(0, 400),
                            }))
                          }
                          placeholder="Add context or feedback before publishing..."
                          className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                      </label>

                      {reel.status === 'pending_approval' && (
                        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer select-none hover:border-blue-300 transition-colors">
                          <input
                            type="checkbox"
                            checked={consented}
                            onChange={(e) =>
                              setConsentById((prev) => ({ ...prev, [reel.id]: e.target.checked }))
                            }
                            className="mt-0.5 w-4 h-4 accent-blue-600 rounded shrink-0"
                          />
                          <span className="text-sm text-slate-700 leading-snug">
                            I approve this reel, its caption styling, and allow publishing to the selected social media platforms on the scheduled date.
                          </span>
                        </label>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            void onReturnToDraft(reel.id, note);
                            showToast('Returned reel to drafts');
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          Return to draft
                        </button>

                        {reel.status === 'pending_approval' && (
                          <button
                            type="button"
                            disabled={!consented}
                            onClick={() => {
                              void onApproveReel(
                                reel.id,
                                selectedPlatforms,
                                note,
                                false,
                                scheduledDate,
                                scheduledTime
                              );
                              showToast('Approved and scheduled for upload');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            Approve &amp; schedule upload
                          </button>
                        )}

                        {reel.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => {
                              void onApproveReel(
                                reel.id,
                                selectedPlatforms,
                                note,
                                true,
                                scheduledDate,
                                scheduledTime
                              );
                              showToast('Published and analytics tracking started');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer"
                          >
                            <Send className="w-4 h-4" />
                            Publish now &amp; track
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                    {confirmDeleteId === reel.id ? (
                      <>
                        <span className="text-xs text-slate-600 mr-auto">Delete this reel permanently?</span>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onDeleteReel(reel.id);
                            setConfirmDeleteId(null);
                            showToast('Reel deleted');
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                        >
                          Confirm delete
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(reel.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete reel
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
