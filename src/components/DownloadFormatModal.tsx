import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Volume2,
  X,
} from 'lucide-react';
import {
  EXPORT_FORMAT_OPTIONS,
  getExportFormatMeta,
  type ExportVideoFormat,
} from '../lib/videoRender';
import type { ReadyDownloadItem } from '../lib/download';
import { formatFileSize } from '../lib/savedVideosStore';
import { formatTimecode } from '../lib/validation';

export type ExportQuality = 'standard' | 'hd';

interface DownloadFormatModalProps {
  open: boolean;
  title: string;
  aspectRatioLabel: string;
  durationSec: number;
  baseWidth: number;
  baseHeight: number;
  defaultFormat?: ExportVideoFormat;
  isProcessing: boolean;
  statusText?: string;
  errorText?: string;
  readyItem?: ReadyDownloadItem | null;
  onClose: () => void;
  onClearReady?: () => void;
  onConfirm: (format: ExportVideoFormat, quality: ExportQuality) => Promise<void> | void;
}

function getTargetDimensions(
  baseWidth: number,
  baseHeight: number,
  quality: ExportQuality
): { width: number; height: number } {
  const safeW = Math.max(256, Math.round(baseWidth || 720));
  const safeH = Math.max(256, Math.round(baseHeight || 1280));
  const isLandscape = safeW > safeH;
  const isSquare = Math.abs(safeW - safeH) < 16;

  if (quality === 'hd') {
    if (isSquare) return { width: 1080, height: 1080 };
    if (isLandscape) return { width: 1920, height: 1080 };
    const targetH = Math.abs(safeW / safeH - 0.8) < 0.05 ? 1350 : 1920;
    return { width: 1080, height: targetH };
  }

  if (isSquare) return { width: 720, height: 720 };
  if (isLandscape) return { width: 1280, height: 720 };
  const targetH = Math.abs(safeW / safeH - 0.8) < 0.05 ? 900 : 1280;
  return { width: 720, height: targetH };
}

export function DownloadFormatModal({
  open,
  title,
  aspectRatioLabel,
  durationSec,
  baseWidth,
  baseHeight,
  defaultFormat = 'mp4',
  isProcessing,
  statusText,
  errorText,
  readyItem,
  onClose,
  onClearReady,
  onConfirm,
}: DownloadFormatModalProps) {
  const [selectedFormat, setSelectedFormat] = useState<ExportVideoFormat>(defaultFormat);
  const [selectedQuality, setSelectedQuality] = useState<ExportQuality>('standard');

  useEffect(() => {
    if (!open) return;
    setSelectedFormat(defaultFormat);
    setSelectedQuality(Math.max(baseWidth, baseHeight) >= 1600 ? 'hd' : 'standard');
  }, [open, defaultFormat, baseWidth, baseHeight]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, isProcessing, onClose]);

  if (!open) return null;

  const activeMeta = getExportFormatMeta(selectedFormat);
  const standardDims = getTargetDimensions(baseWidth, baseHeight, 'standard');
  const hdDims = getTargetDimensions(baseWidth, baseHeight, 'hd');
  const readyExt = readyItem?.filename.split('.').pop()?.toUpperCase() || activeMeta.label.toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (!isProcessing) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="download-format-modal-title"
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="download-format-modal-title"
              className="text-lg font-bold text-slate-900 leading-tight"
            >
              Download video
            </h2>
            <p className="text-xs text-slate-500 mt-1 truncate">
              {title} · {aspectRatioLabel} · {formatTimecode(durationSec)}
            </p>
          </div>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            aria-label="Close download dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          {/* Format List */}
          <div>
            <p className="text-xs font-semibold text-slate-800 mb-2.5">
              Choose video format
            </p>
            <div className="grid grid-cols-1 gap-2">
              {EXPORT_FORMAT_OPTIONS.map((opt) => {
                const isSelected = selectedFormat === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => {
                      setSelectedFormat(opt.id);
                      if (readyItem) onClearReady?.();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`inline-flex items-center justify-center w-12 h-8 rounded-lg font-mono text-xs font-bold shrink-0 ${
                          isSelected
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        .{opt.ext.toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {opt.label}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {opt.codecSummary}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {opt.bestFor}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resolution / Quality */}
          <div>
            <p className="text-xs font-semibold text-slate-800 mb-2">
              Resolution
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => {
                  setSelectedQuality('standard');
                  if (readyItem) onClearReady?.();
                }}
                className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                  selectedQuality === 'standard'
                    ? 'border-blue-500 bg-blue-50/70 text-blue-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold">720p Standard</div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {standardDims.width}×{standardDims.height} · Fast
                </div>
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => {
                  setSelectedQuality('hd');
                  if (readyItem) onClearReady?.();
                }}
                className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                  selectedQuality === 'hd'
                    ? 'border-blue-500 bg-blue-50/70 text-blue-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold">1080p HD</div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  {hdDims.width}×{hdDims.height} · Crisp
                </div>
              </button>
            </div>
          </div>

          {/* Live Status / Ready / Error */}
          {isProcessing && (
            <div className="flex items-center gap-2.5 rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs text-blue-800">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-blue-600" />
              <span className="font-medium">
                {statusText || `Preparing ${activeMeta.label} video with audio...`}
              </span>
            </div>
          )}

          {errorText && !isProcessing && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorText}</span>
            </div>
          )}

          {readyItem && !isProcessing && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span className="truncate">{readyItem.filename}</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-700/90 mt-1">
                  <span className="inline-flex items-center gap-1">
                    <Film className="w-3 h-3" />
                    {formatTimecode(readyItem.durationSec || durationSec)}
                  </span>
                  <span>·</span>
                  <span>{formatFileSize(readyItem.sizeBytes)}</span>
                  {readyItem.hasAudio !== false && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Volume2 className="w-3 h-3" />
                        Audio
                      </span>
                    </>
                  )}
                </div>
              </div>
              <a
                href={readyItem.url}
                download={readyItem.filename}
                rel="noopener"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download {readyExt}
              </a>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors disabled:opacity-50"
          >
            {readyItem ? 'Done' : 'Cancel'}
          </button>

          {readyItem && !isProcessing ? (
            <button
              type="button"
              onClick={() => void onConfirm(selectedFormat, selectedQuality)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
            >
              Re-export .{selectedFormat.toUpperCase()}
            </button>
          ) : (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void onConfirm(selectedFormat, selectedQuality)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors disabled:opacity-60"
            >
              {isProcessing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {isProcessing ? 'Preparing...' : `Prepare ${activeMeta.label}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function resolveExportDimensions(
  baseWidth: number,
  baseHeight: number,
  quality: ExportQuality
): { width: number; height: number } {
  return getTargetDimensions(baseWidth, baseHeight, quality);
}
