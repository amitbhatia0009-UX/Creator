import React from 'react';
import { PLATFORM_META, type PlatformConnection } from '../types';

interface PlatformsViewProps {
  platforms: PlatformConnection[];
  onUpdatePlatform: (next: PlatformConnection) => Promise<void> | void;
}

export function PlatformsView({ platforms, onUpdatePlatform }: PlatformsViewProps) {
  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Platforms</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Manage your social destinations and enforce explicit approval rules before any reel is uploaded.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {platforms.map((conn) => {
          const meta = PLATFORM_META[conn.platform];
          return (
            <section
              key={conn.id}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{meta.label}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {meta.aspectNote} · {conn.connected ? 'Publishing enabled' : 'Not connected'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onUpdatePlatform({ ...conn, connected: !conn.connected })}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    conn.connected
                      ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {conn.connected ? 'Disconnect' : 'Allow access'}
                </button>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Account handle</span>
                <input
                  type="text"
                  value={conn.handle}
                  onChange={(e) =>
                    void onUpdatePlatform({ ...conn, handle: e.target.value.slice(0, 80) })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">Default hashtags</span>
                <input
                  type="text"
                  value={conn.defaultHashtags}
                  onChange={(e) =>
                    void onUpdatePlatform({
                      ...conn,
                      defaultHashtags: e.target.value.slice(0, 280),
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </label>

              <label className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100 cursor-pointer">
                <div>
                  <span className="block text-sm font-medium text-slate-900">
                    Require manual approval before upload
                  </span>
                  <span className="block text-xs text-slate-500">
                    Reels stay in the Approvals queue until explicitly cleared
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={conn.requireApproval}
                  onChange={(e) =>
                    void onUpdatePlatform({ ...conn, requireApproval: e.target.checked })
                  }
                  className="w-4 h-4 accent-blue-600 shrink-0"
                />
              </label>
            </section>
          );
        })}
      </div>
    </div>
  );
}
