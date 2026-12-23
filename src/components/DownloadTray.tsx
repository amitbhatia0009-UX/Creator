import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileDown, X } from 'lucide-react';
import {
  dismissReadyDownload,
  subscribeReadyDownloads,
  type ReadyDownloadItem,
} from '../lib/download';
import { formatFileSize } from '../lib/savedVideosStore';
import { formatTimecode } from '../lib/validation';

function formatExtLabel(filename: string, contentType: string): string {
  const match = filename.match(/\.([a-z0-9]{2,5})$/i);
  if (match) return match[1].toUpperCase();
  const base = contentType.split('/')[1] || 'FILE';
  return base.split(';')[0].toUpperCase();
}

export function DownloadTray() {
  const [items, setItems] = useState<ReadyDownloadItem[]>([]);

  useEffect(() => {
    return subscribeReadyDownloads(setItems);
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 w-[348px] max-w-[calc(100vw-2rem)]"
    >
      {items.map((item) => (
        <div
          key={item.id}
          className="bg-slate-900 text-white border border-slate-700/80 rounded-xl shadow-2xl p-3.5 flex flex-col gap-2.5"
        >
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-300 flex items-center justify-center shrink-0 mt-0.5">
              <FileDown className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate" title={item.filename}>
                {item.filename}
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                {formatExtLabel(item.filename, item.contentType)} · {formatFileSize(item.sizeBytes)}
                {item.durationSec && item.durationSec > 0 ? ` · ${formatTimecode(item.durationSec)}` : ''}
                {item.hasAudio ? ' · Audio' : ''}
              </p>
            </div>
            <button
              type="button"
              aria-label={`Dismiss ${item.filename}`}
              onClick={() => dismissReadyDownload(item.id)}
              className="p-1 text-slate-400 hover:text-white rounded-md transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
            <span className="text-[11px] text-slate-400 leading-tight">
              Didn&apos;t start automatically?
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={item.url}
                download={item.filename}
                rel="noopener"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Save to PC
              </a>
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                title="Open download in new tab"
                aria-label={`Open ${item.filename} in new tab`}
                className="p-1.5 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
