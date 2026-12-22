import React from 'react';
import { PLATFORM_META, type PlatformConnection, type SocialPlatform } from '../types';

interface PlatformsViewProps {
  platforms: PlatformConnection[];
  onUpdatePlatform: (next: PlatformConnection) => Promise<void> | void;
}

const PLATFORM_MONOGRAM: Record<SocialPlatform, { code: string; bg: string; fg: string }> = {
  instagram: { code: 'IG', bg: 'bg-slate-900', fg: 'text-white' },
  youtube: { code: 'YT', bg: 'bg-red-600', fg: 'text-white' },
  tiktok: { code: 'TT', bg: 'bg-slate-950', fg: 'text-white' },
  linkedin: { code: 'IN', bg: 'bg-blue-700', fg: 'text-white' },
};

export function PlatformsView({ platforms, onUpdatePlatform }: PlatformsViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
          Platforms
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage your social destinations and enforce explicit approval rules before any reel is uploaded.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {platforms.map((conn) => {
          const meta = PLATFORM_META[conn.platform];
          const mono = PLATFORM_MONOGRAM[conn.platform];
          return (
            <section
              key={conn.id}
              className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={`w-11 h-11 rounded-xl ${mono.bg} ${mono.fg} flex items-center justify-center text-sm font-bold tracking-tight shrink-0`}
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {mono.code}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">{meta.label}</h2>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {meta.aspectNote} ·{' '}
                      <span className={conn.connected ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                        {conn.connected ? 'Publishing enabled' : 'Not connected'}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onUpdatePlatform({ ...conn, connected: !conn.connected })}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    conn.connected
                      ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {conn.connected ? 'Disconnect' : 'Allow access'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Account handle</span>
                  <input
                    type="text"
                    value={conn.handle}
                    onChange={(e) =>
                      void onUpdatePlatform({ ...conn, handle: e.target.value.slice(0, 80) })
                    }
                    className="mt-1.5 w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white text-slate-900 transition-colors"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Default hashtags</span>
                  <input
                    type="text"
                    value={conn.defaultHashtags}
                    onChange={(e) =>
                      void onUpdatePlatform({
                        ...conn,
                        defaultHashtags: e.target.value.slice(0, 280),
                      })
                    }
                    className="mt-1.5 w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white text-slate-900 transition-colors"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-100">
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Require manual approval before upload
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Reels stay in the Approvals queue until explicitly cleared
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={conn.requireApproval}
                  aria-label="Require manual approval before upload"
                  onClick={() =>
                    void onUpdatePlatform({ ...conn, requireApproval: !conn.requireApproval })
                  }
                  className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                    conn.requireApproval ? 'bg-blue-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                      conn.requireApproval ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
