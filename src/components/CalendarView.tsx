import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Sparkles, Trash2, X } from 'lucide-react';
import {
  PLATFORM_META,
  STATUS_META,
  type ReelRecord,
  type ReelStatus,
} from '../types';
import { formatTimecode } from '../lib/validation';
import { ReelCanvasPreview } from './ReelCanvasPreview';

interface CalendarViewProps {
  reels: ReelRecord[];
  activeMonthDate: Date;
  onChangeMonth: (next: Date) => void;
  onEditInStudio: (reelId: string) => void;
  onOpenApprovals: (reelId: string) => void;
  onRescheduleReel: (reelId: string, date: string, time: string) => Promise<void> | void;
  onApplySchedulePlan: (updates: Array<{ id: string; scheduledDate: string; scheduledTime: string }>) => Promise<void> | void;
  onDeleteReel: (reelId: string) => Promise<void> | void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function CalendarView({
  reels,
  activeMonthDate,
  onChangeMonth,
  onEditInStudio,
  onOpenApprovals,
  onRescheduleReel,
  onApplySchedulePlan,
  onDeleteReel,
}: CalendarViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | ReelStatus>('all');
  const [selectedReelId, setSelectedReelId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isPlanning, setIsPlanning] = useState(false);
  const [planMessage, setPlanMessage] = useState('');
  const [planError, setPlanError] = useState('');

  const formatLocalDate = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const year = activeMonthDate.getFullYear();
  const month = activeMonthDate.getMonth();
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthLabel = activeMonthDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const todayStr = formatLocalDate(new Date());

  const filteredReels = useMemo(
    () => reels.filter((r) => statusFilter === 'all' || r.status === statusFilter),
    [reels, statusFilter]
  );

  const reelsByDate = useMemo(() => {
    const map = new Map<string, ReelRecord[]>();
    filteredReels.forEach((r) => {
      const list = map.get(r.scheduledDate) ?? [];
      list.push(r);
      map.set(r.scheduledDate, list);
    });
    return map;
  }, [filteredReels]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const cells: Array<{ dateStr: string; dayNum: number; inMonth: boolean }> = [];

    const prevMonthDays = new Date(year, month, 0).getDate();
    for (let i = startWeekday - 1; i >= 0; i -= 1) {
      const d = prevMonthDays - i;
      const prevDate = new Date(year, month - 1, d);
      cells.push({
        dateStr: formatLocalDate(prevDate),
        dayNum: d,
        inMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({
        dateStr: `${monthKey}-${String(d).padStart(2, '0')}`,
        dayNum: d,
        inMonth: true,
      });
    }

    const trailing = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= trailing; d += 1) {
      const nextDate = new Date(year, month + 1, d);
      cells.push({
        dateStr: formatLocalDate(nextDate),
        dayNum: d,
        inMonth: false,
      });
    }

    return cells;
  }, [year, month, monthKey]);

  const selectedReel = reels.find((r) => r.id === selectedReelId) ?? null;

  const monthCounts = useMemo(() => {
    const inMonth = reels.filter((r) => r.scheduledDate.startsWith(monthKey));
    return {
      total: inMonth.length,
      pending: inMonth.filter((r) => r.status === 'pending_approval').length,
      approved: inMonth.filter((r) => r.status === 'approved').length,
      published: inMonth.filter((r) => r.status === 'published').length,
    };
  }, [reels, monthKey]);

  const handleAutoPlan = async () => {
    const editable = reels.filter((r) => r.status !== 'published');
    if (editable.length === 0) {
      setPlanMessage('All reels are already published.');
      return;
    }
    setIsPlanning(true);
    setPlanError('');
    setPlanMessage('');
    try {
      const res = await fetch('/api/ai/plan-month', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthKey,
          reels: editable.map((r) => ({
            id: r.id,
            title: r.title,
            platforms: r.platforms,
            status: r.status,
          })),
        }),
      });
      const data = (await res.json()) as {
        schedule?: Array<{ id: string; scheduledDate: string; scheduledTime: string }>;
        error?: string;
      };
      if (!res.ok || !data.schedule) {
        throw new Error(data.error || 'Could not optimize schedule.');
      }
      await onApplySchedulePlan(data.schedule);
      setPlanMessage(`Spaced ${data.schedule.length} upcoming reels across ${monthLabel}.`);
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : 'Auto-planning failed.');
    } finally {
      setIsPlanning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            Monthly calendar
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Plan, drag-free reschedule, and review every reel before it goes live in {monthLabel}.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="inline-flex items-center border border-slate-200/90 rounded-lg bg-white overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => onChangeMonth(new Date(year, month - 1, 1))}
              className="p-2 hover:bg-slate-50 text-slate-600 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-sm font-semibold text-slate-900 min-w-[146px] text-center whitespace-nowrap">
              {monthLabel}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => onChangeMonth(new Date(year, month + 1, 1))}
              className="p-2 hover:bg-slate-50 text-slate-600 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onChangeMonth(new Date())}
            className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200/90 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            Today
          </button>

          <button
            type="button"
            disabled={isPlanning}
            onClick={handleAutoPlan}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer shadow-xs"
          >
            <Sparkles className="w-4 h-4" />
            {isPlanning ? 'Planning...' : 'Auto-plan month'}
          </button>
        </div>
      </div>

      {/* Clean Monthly Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/90 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Scheduled</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">{monthCounts.total}</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Awaiting approval</p>
          <p className="text-2xl font-bold text-amber-600 mt-1 font-mono tabular-nums">{monthCounts.pending}</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Approved</p>
          <p className="text-2xl font-bold text-blue-600 mt-1 font-mono tabular-nums">{monthCounts.approved}</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Published</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1 font-mono tabular-nums">{monthCounts.published}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'draft', label: 'Draft' },
              { id: 'pending_approval', label: 'Pending' },
              { id: 'approved', label: 'Approved' },
              { id: 'published', label: 'Published' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === f.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {(planMessage || planError) && (
          <p className={`text-xs font-medium ${planError ? 'text-red-600' : 'text-blue-700'}`}>
            {planError || planMessage}
          </p>
        )}
      </div>

      {/* Calendar Grid */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-7 border-b border-slate-200/80 bg-slate-50/90">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-3 px-3 text-xs font-semibold text-slate-500">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 auto-rows-[minmax(136px,auto)] divide-x divide-y divide-slate-100">
          {calendarCells.map((cell) => {
            const entries = reelsByDate.get(cell.dateStr) ?? [];
            const isToday = cell.dateStr === todayStr;
            return (
              <div
                key={cell.dateStr}
                className={`p-2 flex flex-col gap-1.5 transition-colors ${
                  isToday
                    ? 'bg-blue-50/45'
                    : cell.inMonth
                      ? 'bg-white'
                      : 'bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between px-0.5">
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      isToday
                        ? 'font-bold text-blue-700'
                        : cell.inMonth
                          ? 'font-medium text-slate-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {cell.dayNum}
                    {isToday ? ' · Today' : ''}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {entries.map((reel) => {
                    const info = STATUS_META[reel.status];
                    return (
                      <button
                        key={reel.id}
                        type="button"
                        onClick={() => setSelectedReelId(reel.id)}
                        className="w-full text-left p-1.5 rounded-lg border border-slate-200/90 bg-white hover:border-blue-400 hover:shadow-xs transition-all flex gap-2 items-start cursor-pointer group"
                      >
                        <img
                          src={reel.thumbnailUrl}
                          alt={reel.title}
                          referrerPolicy="no-referrer"
                          className="w-7 h-10 rounded-[4px] object-cover shrink-0 bg-slate-900 hidden sm:block"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11.5px] font-semibold text-slate-900 line-clamp-2 leading-tight group-hover:text-blue-700 transition-colors">
                            {reel.title}
                          </p>
                          <div className="flex items-center gap-1 mt-1 text-[10.5px] text-slate-500">
                            <span className="font-mono tabular-nums">{reel.scheduledTime}</span>
                            <span aria-hidden="true">·</span>
                            <span className={info.textClass}>{info.label.split(' ')[0]}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Reel Drawer */}
      {selectedReel && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-end"
          onClick={() => setSelectedReelId(null)}
        >
          <aside
            className="w-full max-w-md h-full bg-white border-l border-slate-200 p-6 overflow-y-auto studio-scroll flex flex-col gap-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className={`text-xs font-semibold ${STATUS_META[selectedReel.status].textClass}`}>
                  {STATUS_META[selectedReel.status].label}
                </p>
                <h2 className="text-lg font-bold text-slate-900 mt-1 leading-snug">
                  {selectedReel.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setSelectedReelId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="screening-stage rounded-2xl p-5 flex justify-center">
              <ReelCanvasPreview reel={selectedReel} compact variant="dark" />
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <CalendarIcon className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">{formatTimecode(selectedReel.durationSec)}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedReel.platforms.map((p) => PLATFORM_META[p].short).join(', ')}</span>
              </div>

              {selectedReel.status !== 'published' && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-600">Date</span>
                    <input
                      type="date"
                      value={selectedReel.scheduledDate}
                      onChange={(e) =>
                        void onRescheduleReel(
                          selectedReel.id,
                          e.target.value,
                          selectedReel.scheduledTime
                        )
                      }
                      className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-600">Time</span>
                    <input
                      type="time"
                      value={selectedReel.scheduledTime}
                      onChange={(e) =>
                        void onRescheduleReel(
                          selectedReel.id,
                          selectedReel.scheduledDate,
                          e.target.value
                        )
                      }
                      className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
                    />
                  </label>
                </div>
              )}

              <p className="text-xs text-slate-600 leading-relaxed pt-2">
                {selectedReel.description}
              </p>
            </div>

            <div className="mt-auto pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onEditInStudio(selectedReel.id);
                    setSelectedReelId(null);
                    setConfirmDelete(false);
                  }}
                  className="flex-1 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Edit captions
                </button>
                {selectedReel.status !== 'published' && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenApprovals(selectedReel.id);
                      setSelectedReelId(null);
                      setConfirmDelete(false);
                    }}
                    className="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    Review & approve
                  </button>
                )}
              </div>

              {confirmDelete ? (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-600">Delete this reel permanently?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void onDeleteReel(selectedReel.id);
                        setSelectedReelId(null);
                        setConfirmDelete(false);
                      }}
                      className="px-3 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer"
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete reel
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
