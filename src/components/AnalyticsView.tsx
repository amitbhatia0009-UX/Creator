import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ArrowUpDown, Lightbulb, Loader2, Sparkles, TrendingUp } from 'lucide-react';
import {
  PLATFORM_META,
  type ReelRecord,
  type SocialPlatform,
} from '../types';
import { formatCompactNumber, formatTimecode } from '../lib/validation';

interface AnalyticsViewProps {
  reels: ReelRecord[];
  onOpenStudio: (reelId: string) => void;
}

type SortKey = 'views' | 'likes' | 'shares' | 'watchRate';

interface AnalyticsInsights {
  headline: string;
  topPatterns: string[];
  dropOffDiagnosis: string;
  nextReelIdeas: Array<{
    title: string;
    hook: string;
    format: string;
    whyItFits: string;
  }>;
}

const VIEWS_CHART_MARGIN = { top: 8, right: 12, left: -10, bottom: 0 };
const PLATFORM_CHART_MARGIN = { top: 8, right: 8, left: -10, bottom: 0 };
const RETENTION_CHART_MARGIN = { top: 8, right: 12, left: -18, bottom: 0 };
const AXIS_TICK_STYLE = { fontSize: 12, fill: '#64748B' };
const DARK_TOOLTIP_STYLE = {
  backgroundColor: '#0F172A',
  border: 'none',
  borderRadius: '10px',
  color: '#F8FAFC',
  fontSize: '12px',
  boxShadow: '0 10px 25px -5px rgba(15,23,42,0.25)',
};
const RETENTION_TOOLTIP_STYLE = {
  backgroundColor: '#0F172A',
  border: 'none',
  borderRadius: '10px',
  color: '#F8FAFC',
  fontSize: '12px',
};
const VIEWS_ITEM_STYLE = { color: '#93C5FD' };
const VIEWS_LABEL_STYLE = { color: '#CBD5E1', marginBottom: '2px' };
const PLATFORM_ITEM_STYLE = { color: '#E2E8F0' };
const PLATFORM_CURSOR_STYLE = { fill: '#F1F5F9' };
const PLATFORM_BAR_RADIUS: [number, number, number, number] = [8, 8, 0, 0];
const RETENTION_DOMAIN: [number, number] = [0, 100];
const RETENTION_ITEM_STYLE = { color: '#4ADE80' };
const RETENTION_DOT_STYLE = { r: 3.5, fill: '#16A34A', strokeWidth: 0 };
const formatAxisCompact = (v: unknown) => formatCompactNumber(Number(v));

export function AnalyticsView({ reels, onOpenStudio }: AnalyticsViewProps) {
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>('all');
  const [sortKey, setSortKey] = useState<SortKey>('views');
  const [insights, setInsights] = useState<AnalyticsInsights | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [insightsError, setInsightsError] = useState('');

  const publishedReels = useMemo(() => {
    return reels.filter((r) => {
      if (r.status !== 'published') return false;
      if (platformFilter !== 'all' && !r.platforms.includes(platformFilter)) return false;
      return true;
    });
  }, [reels, platformFilter]);

  const totals = useMemo(() => {
    const views = publishedReels.reduce((acc, r) => acc + r.views, 0);
    const likes = publishedReels.reduce((acc, r) => acc + r.likes, 0);
    const comments = publishedReels.reduce((acc, r) => acc + r.comments, 0);
    const shares = publishedReels.reduce((acc, r) => acc + r.shares, 0);
    const watchRate =
      publishedReels.length > 0
        ? Math.round(publishedReels.reduce((acc, r) => acc + r.watchRate, 0) / publishedReels.length)
        : 0;
    const engagementRate = views > 0 ? (((likes + comments + shares) / views) * 100).toFixed(1) : '0.0';

    return { views, likes, comments, shares, watchRate, engagementRate, count: publishedReels.length };
  }, [publishedReels]);

  const timelineData = useMemo(() => {
    if (publishedReels.length === 0) return [];
    const sorted = [...publishedReels].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
    return sorted.map((r) => ({
      date: r.scheduledDate.slice(5),
      views: r.views,
      engagement: r.likes + r.comments + r.shares,
      title: r.title,
    }));
  }, [publishedReels]);

  const platformBreakdown = useMemo(() => {
    const weights: Record<SocialPlatform, number> = {
      facebook: 0.22,
      mojo: 0.14,
      instagram: 0.36,
      youtube: 0.28,
      tiktok: 0.24,
      linkedin: 0.12,
      snapchat: 0.16,
    };
    return (Object.keys(PLATFORM_META) as SocialPlatform[]).map((p) => {
      const relevant = reels.filter((r) => r.status === 'published' && r.platforms.includes(p));
      const viewSum = relevant.reduce((sum, r) => sum + Math.round(r.views * (weights[p] + 0.15)), 0);
      const shareSum = relevant.reduce((sum, r) => sum + Math.round(r.shares * (weights[p] + 0.15)), 0);
      return {
        platform: PLATFORM_META[p].label.split(' ')[0],
        views: viewSum,
        shares: shareSum,
      };
    });
  }, [reels]);

  const retentionCurve = useMemo(() => {
    const base = totals.watchRate || 68;
    return [
      { sec: '0s', retained: 100 },
      { sec: '5s', retained: Math.min(96, base + 20) },
      { sec: '10s', retained: Math.min(90, base + 12) },
      { sec: '15s', retained: Math.min(86, base + 7) },
      { sec: '20s', retained: Math.min(82, base + 3) },
      { sec: '30s', retained: Math.max(30, base) },
      { sec: '40s', retained: Math.max(22, base - 9) },
    ];
  }, [totals.watchRate]);

  const sortedTable = useMemo(() => {
    return [...publishedReels].sort((a, b) => b[sortKey] - a[sortKey]);
  }, [publishedReels, sortKey]);

  const handleAnalyzePerformance = async () => {
    if (publishedReels.length === 0 || isAnalyzing) return;
    setIsAnalyzing(true);
    setInsightsError('');
    try {
      const res = await fetch('/api/ai/analytics-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platformFilter,
          reels: publishedReels.map((r) => ({
            title: r.title,
            hook: r.hook,
            durationSec: r.durationSec,
            platforms: r.platforms,
            views: r.views,
            likes: r.likes,
            comments: r.comments,
            shares: r.shares,
            watchRate: r.watchRate,
          })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<AnalyticsInsights> & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not analyze reel performance.');
      }
      setInsights({
        headline: data.headline || '',
        topPatterns: Array.isArray(data.topPatterns) ? data.topPatterns : [],
        dropOffDiagnosis: data.dropOffDiagnosis || '',
        nextReelIdeas: Array.isArray(data.nextReelIdeas) ? data.nextReelIdeas : [],
      });
    } catch (error) {
      setInsightsError(error instanceof Error ? error.message : 'Could not analyze reel performance.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            Analytics
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track views, watch retention, and engagement across every published reel.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(['all', 'facebook', 'mojo', 'instagram', 'youtube', 'tiktok', 'linkedin', 'snapchat'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatformFilter(p)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                platformFilter === p
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p === 'all' ? 'All platforms' : PLATFORM_META[p].label.split(' ')[0]}
            </button>
          ))}
        </div>
      </div>

      {/* 4-Column Full-Width KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/90 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Total views</p>
          <p className="text-3xl font-bold tracking-tight text-slate-900 mt-2 font-mono tabular-nums">
            {formatCompactNumber(totals.views)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">Across {totals.count} published reels</p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Avg. watch rate</p>
          <p className="text-3xl font-bold tracking-tight text-slate-900 mt-2 font-mono tabular-nums">
            {totals.watchRate}%
          </p>
          <p className="text-xs text-emerald-700 font-medium mt-1.5">Target benchmark 65%</p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Engagement rate</p>
          <p className="text-3xl font-bold tracking-tight text-slate-900 mt-2 font-mono tabular-nums">
            {totals.engagementRate}%
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {formatCompactNumber(totals.likes)} likes · {formatCompactNumber(totals.shares)} shares
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Published reels</p>
          <p className="text-3xl font-bold tracking-tight text-slate-900 mt-2 font-mono tabular-nums">
            {totals.count}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {reels.filter((r) => r.status === 'pending_approval').length} awaiting approval
          </p>
        </div>
      </div>

      {publishedReels.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h2 className="text-base font-semibold text-slate-900">No published metrics yet</h2>
          <p className="text-sm text-slate-600 mt-1">
            Approve and publish a reel from the Approvals tab to start tracking performance.
          </p>
        </div>
      ) : (
        <>
          {/* AI Performance Insights Card */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  AI performance insights
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Get data-backed patterns, retention advice, and next reel ideas from your published metrics.
                </p>
              </div>
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => void handleAnalyzePerformance()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {isAnalyzing ? 'Analyzing...' : insights ? 'Refresh insights' : 'Analyze performance'}
              </button>
            </div>

            {insightsError && (
              <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{insightsError}</span>
              </div>
            )}

            {insights && (
              <div className="space-y-4 pt-2 border-t border-slate-100">
                {insights.headline && (
                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                    {insights.headline}
                  </p>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                      What&apos;s working
                    </h3>
                    <ul className="space-y-1.5">
                      {insights.topPatterns.map((pattern, idx) => (
                        <li key={idx} className="text-xs text-slate-600 leading-relaxed flex gap-2">
                          <span className="text-emerald-600 font-bold shrink-0">•</span>
                          <span>{pattern}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-blue-900">Retention takeaway</h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {insights.dropOffDiagnosis}
                    </p>
                  </div>
                </div>

                {insights.nextReelIdeas.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                      Next reel ideas
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {insights.nextReelIdeas.map((idea, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900 leading-snug">
                              {idea.title}
                            </p>
                            {idea.format && (
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                                {idea.format}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-700 italic">&ldquo;{idea.hook}&rdquo;</p>
                          <p className="text-[11px] text-slate-500 leading-snug">{idea.whyItFits}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Charts Row */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="min-w-0 xl:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h2 className="text-sm font-bold text-slate-900 mb-1">Views trend</h2>
              <p className="text-xs text-slate-500 mb-5">Views earned per published release date</p>
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={260} minWidth={0} debounce={60}>
                  <AreaChart data={timelineData} margin={VIEWS_CHART_MARGIN}>
                    <defs>
                      <linearGradient id="viewsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="date" tick={AXIS_TICK_STYLE} axisLine={false} tickLine={false} />
                    <YAxis
                      tickFormatter={formatAxisCompact}
                      tick={AXIS_TICK_STYLE}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={DARK_TOOLTIP_STYLE}
                      itemStyle={VIEWS_ITEM_STYLE}
                      labelStyle={VIEWS_LABEL_STYLE}
                    />
                    <Area
                      type="monotone"
                      dataKey="views"
                      stroke="#2563EB"
                      strokeWidth={2.5}
                      fill="url(#viewsFill)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="min-w-0 xl:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h2 className="text-sm font-bold text-slate-900 mb-1">Platform reach</h2>
              <p className="text-xs text-slate-500 mb-5">Estimated view distribution by destination</p>
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={260} minWidth={0} debounce={60}>
                  <BarChart data={platformBreakdown} margin={PLATFORM_CHART_MARGIN}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="platform" tick={AXIS_TICK_STYLE} axisLine={false} tickLine={false} />
                    <YAxis
                      tickFormatter={formatAxisCompact}
                      tick={AXIS_TICK_STYLE}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={PLATFORM_CURSOR_STYLE}
                      contentStyle={DARK_TOOLTIP_STYLE}
                      itemStyle={PLATFORM_ITEM_STYLE}
                    />
                    <Bar
                      dataKey="views"
                      fill="#0F172A"
                      radius={PLATFORM_BAR_RADIUS}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Retention Curve & Top Reels Table */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="min-w-0 xl:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h2 className="text-sm font-bold text-slate-900 mb-1">Retention curve</h2>
              <p className="text-xs text-slate-500 mb-5">Share of viewers still watching</p>
              <div className="h-[220px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={220} minWidth={0} debounce={60}>
                  <LineChart data={retentionCurve} margin={RETENTION_CHART_MARGIN}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="sec" tick={AXIS_TICK_STYLE} axisLine={false} tickLine={false} />
                    <YAxis domain={RETENTION_DOMAIN} unit="%" tick={AXIS_TICK_STYLE} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={RETENTION_TOOLTIP_STYLE}
                      itemStyle={RETENTION_ITEM_STYLE}
                    />
                    <Line
                      type="monotone"
                      dataKey="retained"
                      stroke="#16A34A"
                      strokeWidth={2.5}
                      dot={RETENTION_DOT_STYLE}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="xl:col-span-8 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Published reel performance</h2>
                <span className="text-xs text-slate-500">Click column headers to sort</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-medium text-slate-500 bg-slate-50/60">
                      <th className="text-left py-2.5 px-6">Reel</th>
                      <th className="text-left py-2.5 px-3">Date</th>
                      <th className="text-right py-2.5 px-3">
                        <button type="button" onClick={() => setSortKey('views')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-900">
                          Views <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="text-right py-2.5 px-3">
                        <button type="button" onClick={() => setSortKey('likes')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-900">
                          Likes <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="text-right py-2.5 px-3">
                        <button type="button" onClick={() => setSortKey('shares')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-900">
                          Shares <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="text-right py-2.5 px-6">
                        <button type="button" onClick={() => setSortKey('watchRate')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-900">
                          Watch rate <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedTable.map((reel) => (
                      <tr
                        key={reel.id}
                        onClick={() => onOpenStudio(reel.id)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-6">
                          <div className="flex items-center gap-3 min-w-[200px]">
                            <img
                              src={reel.thumbnailUrl}
                              alt={reel.title}
                              referrerPolicy="no-referrer"
                              className="w-8 h-12 rounded object-cover shrink-0 bg-slate-900"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate max-w-[260px]">
                                {reel.title}
                              </p>
                              <p className="text-xs text-slate-500 font-mono tabular-nums">
                                {formatTimecode(reel.durationSec)} · {reel.platforms.map((p) => PLATFORM_META[p].short).join(', ')}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {reel.scheduledDate}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatCompactNumber(reel.views)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCompactNumber(reel.likes)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCompactNumber(reel.shares)}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <div className="inline-flex items-center justify-end gap-2.5">
                            <span className="w-12 h-1.5 rounded-full bg-slate-100 overflow-hidden hidden sm:inline-block" aria-hidden="true">
                              <span
                                className="block h-full bg-emerald-500 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(0, reel.watchRate))}%` }}
                              />
                            </span>
                            <span className="font-mono tabular-nums text-emerald-700 font-semibold w-9 text-right">
                              {reel.watchRate}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
