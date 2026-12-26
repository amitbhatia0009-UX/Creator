import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  getSavedVideoBlob,
  getVideoExtension,
  saveVideoToLibrary,
  type SavedVideoRecord,
} from '../lib/savedVideosStore';
import { formatTimecode } from '../lib/validation';
import {
  uploadYouTubeShort,
  type YouTubeChannelInfo,
  type YouTubePrivacyStatus,
} from '../lib/youtubeAuth';

import {
  getExportFormatMeta,
  renderCardViaServer,
  stageCardRenderViaServer,
  type ExportVideoFormat,
} from '../lib/videoRender';
import {
  readReelMusicPrefs,
  resolveMusicBlobForExport,
} from '../lib/backgroundMusic';
import { getCustomMusicBlob } from '../lib/customMusicStore';
import { readReelMixerPrefs } from '../lib/customSfxStore';
import { registerStagedDownload, stageAndDownloadBlob, type ReadyDownloadItem } from '../lib/download';
import {
  DownloadFormatModal,
  resolveExportDimensions,
  type ExportQuality,
} from './DownloadFormatModal';
import type { CaptionStyle, ReelRecord } from '../types';

interface SavedVideosViewProps {
  videos: SavedVideoRecord[];
  reels?: ReelRecord[];
  isLoading: boolean;
  youtubeChannel?: YouTubeChannelInfo | null;
  youtubeConnecting?: boolean;
  onConnectYouTube?: () => Promise<void> | void;
  onOpenPlatforms?: () => void;
  onToggleKeep: (id: string, kept: boolean) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onEditInStudio: (video: SavedVideoRecord) => Promise<void> | void;
  onOpenStudio: () => void;
}

function formatSavedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getRatioCss(ratio: SavedVideoRecord['aspectRatio']): string {
  if (ratio === '4:5') return '4 / 5';
  if (ratio === '1:1') return '1 / 1';
  if (ratio === '16:9') return '16 / 9';
  return '9 / 16';
}

function buildDownloadFilename(video: SavedVideoRecord, ext = 'mp4'): string {
  const slug = video.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'saved-reel';
  const ratioSlug = video.aspectRatio.replace(':', 'x');
  return `${slug}-${ratioSlug}.${ext}`;
}

interface SavedVideoCardProps {
  video: SavedVideoRecord;
  matchingReel?: ReelRecord;
  isConfirmingDelete: boolean;
  isBusy: boolean;
  isDownloading: boolean;
  readyDownload?: ReadyDownloadItem;
  youtubeConnected: boolean;
  uploadedShortUrl?: string;
  onStartDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onToggleKeep: () => void;
  onEditInStudio: () => void;
  onDownload: () => void;
  onOpenUploadShort: () => void;
}

function extractYouTubeIdFromThumbnail(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const match = url.match(/^https:\/\/(?:i\.ytimg\.com|img\.youtube\.com)\/vi\/([a-zA-Z0-9_-]{11})\//);
  return match ? match[1] : null;
}

function buildYouTubePlayerSrc(videoId: string, startSec = 0): string {
  const safeStart = Math.max(0, Math.floor(startSec || 0));
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const params = new URLSearchParams({
    playsinline: '1',
    controls: '1',
    modestbranding: '1',
    rel: '0',
    start: String(safeStart),
  });
  if (origin) params.set('origin', origin);
  return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
}

function SavedVideoCard({
  video,
  matchingReel,
  isConfirmingDelete,
  isBusy,
  isDownloading,
  readyDownload,
  youtubeConnected,
  uploadedShortUrl,
  onStartDelete,
  onCancelDelete,
  onConfirmDelete,
  onToggleKeep,
  onEditInStudio,
  onDownload,
  onOpenUploadShort,
}: SavedVideoCardProps) {
  const [localVideo, setLocalVideo] = useState<SavedVideoRecord>(video);
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [loadError, setLoadError] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const [repairError, setRepairError] = useState('');
  const autoRepairedRef = React.useRef(false);

  useEffect(() => {
    setLocalVideo(video);
  }, [video]);

  const activeVideo = localVideo;
  const youtubeId =
    activeVideo.youtubeVideoId ||
    (activeVideo.hasMovingVideo === false || activeVideo.sourceType === 'youtube'
      ? extractYouTubeIdFromThumbnail(activeVideo.thumbnailUrl)
      : null);
  const canSwitchToYouTube = Boolean(
    youtubeId && (activeVideo.sourceType === 'youtube' || activeVideo.hasMovingVideo === false)
  );
  const [previewMode, setPreviewMode] = useState<'youtube' | 'mp4'>(
    canSwitchToYouTube && (activeVideo.hasMovingVideo === false || !activeVideo.hasAudio)
      ? 'youtube'
      : 'mp4'
  );
  const useYouTubeStream = canSwitchToYouTube && previewMode === 'youtube';

  const rebuildYouTubeMp4 = React.useCallback(
    async (isActiveCheck: () => boolean = () => true) => {
      if (activeVideo.sourceType === 'uploaded') return;
      setIsRepairing(true);
      setRepairError('');
      setLoadError(false);
      try {
        const targetDur = Math.max(
          5,
          Math.min(30, Math.round(activeVideo.durationSec || matchingReel?.durationSec || 30))
        );
        const resolved = await resolveSavedRenderOptions(activeVideo, matchingReel);
        const rendered = await renderCardViaServer({
          thumbnailUrl: activeVideo.thumbnailUrl || matchingReel?.thumbnailUrl || '',
          voiceVolume: resolved.voiceVolume,
          musicVolume: resolved.musicVolume,
          musicTrackId: resolved.musicTrackId,
          duckingEnabled: resolved.duckingEnabled,
          duckLevel: resolved.duckLevel,
          customMusicBlob: resolved.customMusicBlob,
          sfxVolume: resolved.sfxVolume,
          width: activeVideo.width || 720,
          height: activeVideo.height || 1280,
          durationSec: targetDur,
          focalX: activeVideo.focalX ?? matchingReel?.captionStyle.focalX ?? 50,
          focalY: activeVideo.focalY ?? matchingReel?.captionStyle.focalY ?? 45,
          videoScale: activeVideo.videoScale ?? matchingReel?.captionStyle.videoScale ?? 100,
          fitMode: activeVideo.fitMode || 'contain_blur',
          burnCaptions: Boolean(activeVideo.captionsEnabled),
          format: 'mp4',
          captionStyle: resolved.captionStyle,
          captions:
            activeVideo.captions && activeVideo.captions.length > 0
              ? activeVideo.captions
              : matchingReel?.captions || [],
        });
        const repairedRecord: SavedVideoRecord = {
          ...activeVideo,
          mimeType: 'video/mp4',
          fileSizeBytes: rendered.blob.size,
          durationSec: rendered.durationSec,
          width: rendered.width,
          height: rendered.height,
          hasAudio: rendered.hasAudio,
          hasMovingVideo: true,
          updatedAt: new Date().toISOString(),
        };
        await saveVideoToLibrary(repairedRecord, rendered.blob);
        if (!isActiveCheck()) return;
        setLocalVideo(repairedRecord);
        setVideoUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(new Blob([rendered.blob], { type: 'video/mp4' }));
        });
      } catch (err) {
        if (!isActiveCheck()) return;
        setRepairError(err instanceof Error ? err.message : 'Could not rebuild MP4.');
        setLoadError(true);
      } finally {
        if (isActiveCheck()) setIsRepairing(false);
      }
    },
    [activeVideo, matchingReel]
  );

  const rebuildRef = React.useRef(rebuildYouTubeMp4);
  rebuildRef.current = rebuildYouTubeMp4;
  const activeVideoRef = React.useRef(activeVideo);
  activeVideoRef.current = activeVideo;

  useEffect(() => {
    if (useYouTubeStream) {
      setLoadError(false);
      return;
    }
    let active = true;
    let objectUrl = '';
    setLoadError(false);
    setRepairError('');
    const current = activeVideoRef.current;

    void getSavedVideoBlob(current.id)
      .then((blob) => {
        if (!active) return;
        const mime = (blob?.type || current.mimeType || '').toLowerCase();
        const isStaleYouTube =
          current.sourceType !== 'uploaded' &&
          (!blob ||
            blob.size === 0 ||
            !mime.includes('mp4') ||
            !current.hasAudio ||
            current.hasMovingVideo === false ||
            current.durationSec < 5);

        if (isStaleYouTube && !autoRepairedRef.current) {
          autoRepairedRef.current = true;
          void rebuildRef.current(() => active);
          return;
        }
        if (!blob || blob.size === 0) {
          setLoadError(true);
          return;
        }
        const typedBlob = new Blob([blob], {
          type: mime.includes('webm')
            ? 'video/webm'
            : mime.includes('quicktime') || mime.includes('mov')
              ? 'video/quicktime'
              : 'video/mp4',
        });
        objectUrl = URL.createObjectURL(typedBlob);
        setVideoUrl(objectUrl);
      })
      .catch(() => {
        if (!active) return;
        if (current.sourceType !== 'uploaded' && !autoRepairedRef.current) {
          autoRepairedRef.current = true;
          void rebuildRef.current(() => active);
        } else {
          setLoadError(true);
        }
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [activeVideo.id, useYouTubeStream]);

  const extLabel = getVideoExtension(activeVideo.mimeType).toUpperCase();
  const focalX = activeVideo.focalX ?? 50;
  const focalY = activeVideo.focalY ?? 50;
  const videoScaleFactor = Math.max(50, Math.min(300, activeVideo.videoScale ?? 100)) / 100;
  const showAudio = activeVideo.hasAudio || useYouTubeStream;

  return (
    <article
      className={`bg-white rounded-xl border overflow-hidden flex flex-col transition-all duration-150 ${
        activeVideo.kept
          ? 'border-blue-300 shadow-[0_8px_24px_-12px_rgba(37,99,235,0.22)]'
          : 'border-slate-200 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
      }`}
    >
      {/* Playable Video Stage */}
      <div className="bg-[#0B0F17] flex flex-col items-center justify-center p-4 min-h-[280px] gap-2.5">
        {canSwitchToYouTube && (
          <div className="inline-flex items-center p-0.5 bg-white/10 rounded-md text-[10px] font-medium">
            <button
              type="button"
              onClick={() => setPreviewMode('youtube')}
              className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                previewMode === 'youtube'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Video + music
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('mp4')}
              className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                previewMode === 'mp4'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Saved MP4
            </button>
          </div>
        )}
        <div
          className="relative w-full rounded-lg overflow-hidden bg-black ring-1 ring-white/10"
          style={{
            aspectRatio: getRatioCss(video.aspectRatio),
            maxWidth: video.aspectRatio === '16:9' ? '100%' : video.aspectRatio === '1:1' ? '280px' : '230px',
          }}
        >
          {useYouTubeStream && youtubeId ? (
            <iframe
              src={buildYouTubePlayerSrc(youtubeId, video.startSec)}
              title={video.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              style={
                video.aspectRatio === '16:9'
                  ? videoScaleFactor !== 1
                    ? {
                        transform: `scale(${videoScaleFactor})`,
                        transformOrigin: `${focalX}% ${focalY}%`,
                      }
                    : undefined
                  : video.fitMode !== 'cover'
                    ? videoScaleFactor !== 1
                      ? {
                          transform: `translate(-50%, -50%) scale(${videoScaleFactor})`,
                          transformOrigin: 'center center',
                        }
                      : undefined
                    : {
                        left: `${focalX}%`,
                        top: `${focalY}%`,
                        transform: `translate(-${focalX}%, -${focalY}%) scale(${videoScaleFactor})`,
                        transformOrigin: 'center center',
                      }
              }
              className={
                video.aspectRatio === '16:9'
                  ? 'w-full h-full border-0'
                  : video.fitMode !== 'cover'
                    ? 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full aspect-video border-0'
                    : `absolute border-0 ${
                        video.aspectRatio === '9:16'
                          ? 'h-full w-[316%] max-w-none'
                          : video.aspectRatio === '4:5'
                            ? 'h-full w-[222%] max-w-none'
                            : 'h-full w-[178%] max-w-none'
                      }`
              }
            />
          ) : isRepairing ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-slate-200 text-xs gap-2 bg-slate-950">
              <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
              <span>Rebuilding MP4 with video &amp; sound...</span>
            </div>
          ) : videoUrl && !loadError ? (
            <video
              key={videoUrl}
              src={videoUrl}
              controls
              playsInline
              preload="auto"
              onLoadedMetadata={(e) => {
                e.currentTarget.muted = false;
                if (e.currentTarget.volume === 0) e.currentTarget.volume = 1;
              }}
              onError={() => {
                if (activeVideo.sourceType !== 'uploaded' && !autoRepairedRef.current) {
                  autoRepairedRef.current = true;
                  void rebuildYouTubeMp4();
                } else {
                  setLoadError(true);
                }
              }}
              className="w-full h-full object-contain bg-black"
            />
          ) : loadError ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-slate-400 text-xs gap-2">
              <Film className="w-6 h-6 text-slate-500" />
              <span>{repairError || 'Video file unavailable'}</span>
              {activeVideo.sourceType !== 'uploaded' && (
                <button
                  type="button"
                  onClick={() => void rebuildYouTubeMp4()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Rebuild MP4
                </button>
              )}
            </div>
          ) : (
            <div className="w-full h-full bg-slate-900 animate-pulse" />
          )}
        </div>
        {canSwitchToYouTube && previewMode === 'mp4' && !isRepairing && (
          <button
            type="button"
            onClick={() => void rebuildYouTubeMp4()}
            className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Rebuild MP4 with motion &amp; sound
          </button>
        )}
      </div>

      {/* Metadata & Actions */}
      <div className="p-4 flex flex-col flex-1 gap-3">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
              {activeVideo.title}
            </h2>
            {activeVideo.kept && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 shrink-0">
                <BookmarkCheck className="w-3.5 h-3.5" />
                Kept
              </span>
            )}
          </div>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-1.5">
            {useYouTubeStream ? 'YOUTUBE' : extLabel} · {activeVideo.aspectRatio} · {activeVideo.width}×{activeVideo.height} ·{' '}
            {formatTimecode(activeVideo.durationSec)} · {formatFileSize(activeVideo.fileSizeBytes)}
          </p>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 mt-1.5">
            <span>{formatSavedDate(activeVideo.createdAt)}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span
              className={
                useYouTubeStream
                  ? 'text-blue-700 font-medium'
                  : activeVideo.hasMovingVideo === false
                    ? 'text-amber-700 font-medium'
                    : 'text-slate-600'
              }
            >
              {useYouTubeStream
                ? 'Live YouTube video'
                : activeVideo.hasMovingVideo === false
                  ? 'Still frame'
                  : 'Video clip'}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>{activeVideo.captionsEnabled ? 'Captions on' : 'No captions'}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1">
              {showAudio ? (
                <>
                  <Volume2 className="w-3 h-3 text-emerald-600" />
                  {useYouTubeStream ? 'Original audio' : 'Audio'}
                </>
              ) : (
                <>
                  <VolumeX className="w-3 h-3 text-slate-400" />
                  Silent
                </>
              )}
            </span>
          </div>
        </div>

        <div className="mt-auto pt-3 border-t border-slate-100">
          {isConfirmingDelete ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-red-700 truncate">
                {video.kept ? 'Remove kept video?' : 'Delete final video?'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onCancelDelete}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onConfirmDelete}
                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer transition-colors disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onToggleKeep}
                  aria-pressed={video.kept}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    video.kept
                      ? 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {video.kept ? (
                    <>
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      Kept
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-3.5 h-3.5" />
                      Keep
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isBusy || isDownloading}
                  onClick={onDownload}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {isDownloading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  {isDownloading ? 'Preparing...' : 'Download'}
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  aria-label={`Delete ${activeVideo.title}`}
                  title="Delete video"
                  onClick={onStartDelete}
                  className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg border border-transparent hover:border-red-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={isBusy || isDownloading}
                onClick={onEditInStudio}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit in Studio
              </button>
              {canSwitchToYouTube && (
                <p className="text-[10px] text-slate-500 leading-snug">
                  YouTube plays original video &amp; music live above. Exported files contain the framed thumbnail, captions, and synth music (upload the video file for original footage &amp; audio).
                </p>
              )}

              {uploadedShortUrl ? (
                <a
                  href={uploadedShortUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Posted to YouTube Shorts
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <button
                  type="button"
                  disabled={isBusy || isDownloading}
                  onClick={onOpenUploadShort}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                    youtubeConnected
                      ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {youtubeConnected ? 'Post to YouTube Shorts' : 'Connect & post Short'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

interface StagedServerDownloadResponse {
  token: string;
  downloadUrl: string;
  filename: string;
  contentType: string;
  size: number;
  expiresAt: number;
  durationSec?: number;
  hasAudio?: boolean;
}

function getEffectiveTargetDuration(video: SavedVideoRecord, matchingReel?: ReelRecord): number {
  const reelDur = matchingReel?.durationSec || 0;
  const rawDur = video.durationSec || 0;
  const preferred = rawDur < 8 && reelDur > rawDur ? reelDur : Math.max(rawDur, reelDur >= 8 && rawDur + 2 < reelDur ? reelDur : 0);
  return Math.max(5, Math.min(120, Math.round(preferred || rawDur || reelDur || 30)));
}

async function resolveSavedRenderOptions(
  video: SavedVideoRecord,
  matchingReel?: ReelRecord
): Promise<{
  captionStyle?: Partial<CaptionStyle> &
    Pick<
      CaptionStyle,
      'fontSize' | 'textColor' | 'accentColor' | 'preset' | 'alignment' | 'verticalOffset' | 'brandWatermark'
    >;
  musicTrackId: string;
  musicVolume: number;
  duckingEnabled: boolean;
  duckLevel: number;
  voiceVolume: number;
  sfxVolume: number;
  customMusicBlob: Blob | null;
}> {
  const localMusic = readReelMusicPrefs(video.reelId);
  const localMixer = readReelMixerPrefs(video.reelId);
  const musicTrackId = video.musicTrackId ?? localMusic.trackId;
  const musicVolume =
    typeof video.musicVolume === 'number' && Number.isFinite(video.musicVolume)
      ? video.musicVolume
      : localMixer.musicVolume;
  const duckingEnabled =
    typeof video.duckingEnabled === 'boolean' ? video.duckingEnabled : localMusic.duckingEnabled;
  const duckLevel =
    typeof video.duckLevel === 'number' && Number.isFinite(video.duckLevel)
      ? video.duckLevel
      : localMusic.duckLevel;
  const voiceVolume =
    typeof video.voiceVolume === 'number' && Number.isFinite(video.voiceVolume)
      ? video.voiceVolume
      : localMixer.voiceVolume;
  const sfxVolume =
    typeof video.sfxVolume === 'number' && Number.isFinite(video.sfxVolume)
      ? video.sfxVolume
      : localMixer.sfxVolume;

  const customMusicBlob = await resolveMusicBlobForExport(
    musicTrackId,
    async (rawId) => getCustomMusicBlob(rawId).catch(() => null)
  );

  const baseStyle = matchingReel?.captionStyle;
  const savedStyle = video.captionStyle;
  const mergedCaptionStyle = savedStyle
    ? { ...(baseStyle || {}), ...savedStyle }
    : baseStyle
      ? { ...baseStyle }
      : undefined;

  return {
    captionStyle: mergedCaptionStyle,
    musicTrackId,
    musicVolume,
    duckingEnabled,
    duckLevel,
    voiceVolume,
    sfxVolume,
    customMusicBlob,
  };
}

async function prepareStagedDownload(
  video: SavedVideoRecord,
  matchingReel?: ReelRecord,
  requestedFormat: ExportVideoFormat = 'mp4',
  quality: ExportQuality = 'standard'
): Promise<ReadyDownloadItem | null> {
  const effectiveDuration = getEffectiveTargetDuration(video, matchingReel);
  const targetDims = resolveExportDimensions(video.width || 720, video.height || 1280, quality);
  const fmtMeta = getExportFormatMeta(requestedFormat);
  const filename = buildDownloadFilename(video, requestedFormat);
  const rawBlob = await getSavedVideoBlob(video.id);

  // For YouTube/card videos, render fresh on the server with the saved gradient, caption box style, and music.
  if (video.sourceType !== 'uploaded') {
    try {
      const resolved = await resolveSavedRenderOptions(video, matchingReel);
      const data = await stageCardRenderViaServer(
        {
          thumbnailUrl: video.thumbnailUrl || matchingReel?.thumbnailUrl || '',
          voiceVolume: resolved.voiceVolume,
          musicVolume: resolved.musicVolume,
          musicTrackId: resolved.musicTrackId,
          duckingEnabled: resolved.duckingEnabled,
          duckLevel: resolved.duckLevel,
          customMusicBlob: resolved.customMusicBlob,
          sfxVolume: resolved.sfxVolume,
          width: targetDims.width,
          height: targetDims.height,
          durationSec: effectiveDuration,
          focalX: video.focalX ?? matchingReel?.captionStyle.focalX ?? 50,
          focalY: video.focalY ?? matchingReel?.captionStyle.focalY ?? 45,
          videoScale: video.videoScale ?? matchingReel?.captionStyle.videoScale ?? 100,
          fitMode: video.fitMode || 'contain_blur',
          burnCaptions: Boolean(video.captionsEnabled),
          format: requestedFormat,
          captionStyle: resolved.captionStyle,
          captions:
            video.captions && video.captions.length > 0
              ? video.captions
              : matchingReel?.captions || [],
        },
        filename
      );
      return registerStagedDownload({
        id: data.token,
        filename: data.filename || filename,
        url: data.downloadUrl,
        sizeBytes: data.size,
        contentType: data.contentType || fmtMeta.mimeType,
        durationSec: data.durationSec ? Math.round(data.durationSec) : effectiveDuration,
        hasAudio: Boolean(data.hasAudio),
        expiresAt: data.expiresAt,
      });
    } catch (err) {
      if (!rawBlob || rawBlob.size === 0) {
        throw err instanceof Error ? err : new Error(`Could not prepare ${fmtMeta.label} download.`);
      }
      console.warn(`Staged ${requestedFormat} card render fallback to remux:`, err);
    }
  }

  if (!rawBlob || rawBlob.size === 0) return null;

  const typedBlob: Blob =
    rawBlob.type && rawBlob.type.startsWith('video/')
      ? rawBlob
      : new Blob([rawBlob], { type: video.mimeType || 'video/mp4' });

  if (typedBlob.size <= 44 * 1024 * 1024) {
    const isAlreadyPlayableUpload =
      video.sourceType === 'uploaded' &&
      video.hasAudio &&
      video.durationSec >= 5 &&
      (typedBlob.type || video.mimeType || '').toLowerCase().includes('mp4');
    const params = new URLSearchParams({
      targetDuration: isAlreadyPlayableUpload ? '0' : String(effectiveDuration),
      addMusicIfSilent: isAlreadyPlayableUpload ? '0' : '1',
      stage: '1',
      filename,
      format: requestedFormat,
    });
    const res = await fetch(`/api/video/remux?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: typedBlob,
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `Could not prepare full ${fmtMeta.label} with audio.`);
    }
    const data = (await res.json()) as StagedServerDownloadResponse;
    return registerStagedDownload({
      id: data.token,
      filename: data.filename || filename,
      url: data.downloadUrl,
      sizeBytes: data.size,
      contentType: data.contentType || fmtMeta.mimeType,
      durationSec: data.durationSec ? Math.round(data.durationSec) : effectiveDuration,
      hasAudio: Boolean(data.hasAudio),
      expiresAt: data.expiresAt,
    });
  }

  return stageAndDownloadBlob(
    typedBlob,
    buildDownloadFilename(video, getVideoExtension(typedBlob.type || video.mimeType))
  );
}

async function resolvePlayableMp4Blob(
  video: SavedVideoRecord,
  matchingReel?: ReelRecord
): Promise<Blob | null> {
  const effectiveDuration = getEffectiveTargetDuration(video, matchingReel);

  const rawBlob = await getSavedVideoBlob(video.id);
  const hasUsableBlob = Boolean(rawBlob && rawBlob.size > 0);
  const blobMime = (rawBlob?.type || video.mimeType || '').toLowerCase();
  const isLegacyBroken =
    !hasUsableBlob ||
    !blobMime.includes('mp4') ||
    !video.hasAudio ||
    video.hasMovingVideo === false ||
    video.durationSec < 8 ||
    video.durationSec + 2 < effectiveDuration;

  if (isLegacyBroken && video.sourceType !== 'uploaded') {
    try {
      const resolved = await resolveSavedRenderOptions(video, matchingReel);
      const card = await renderCardViaServer({
        thumbnailUrl: video.thumbnailUrl || matchingReel?.thumbnailUrl || '',
        voiceVolume: resolved.voiceVolume,
        musicVolume: resolved.musicVolume,
        musicTrackId: resolved.musicTrackId,
        duckingEnabled: resolved.duckingEnabled,
        duckLevel: resolved.duckLevel,
        customMusicBlob: resolved.customMusicBlob,
        sfxVolume: resolved.sfxVolume,
        width: video.width || 720,
        height: video.height || 1280,
        durationSec: effectiveDuration,
        focalX: video.focalX ?? matchingReel?.captionStyle.focalX ?? 50,
        focalY: video.focalY ?? matchingReel?.captionStyle.focalY ?? 45,
        videoScale: video.videoScale ?? matchingReel?.captionStyle.videoScale ?? 100,
        fitMode: video.fitMode || 'contain_blur',
        burnCaptions: Boolean(video.captionsEnabled),
        captionStyle: resolved.captionStyle,
        captions:
          video.captions && video.captions.length > 0
            ? video.captions
            : matchingReel?.captions || [],
      });
      if (card.blob.size > 0) return card.blob;
    } catch (err) {
      console.warn('Card repair fallback to remux:', err);
    }
  }

  if (!rawBlob || rawBlob.size === 0) return null;

  let finalBlob: Blob =
    rawBlob.type && (rawBlob.type.startsWith('video/mp4') || rawBlob.type.startsWith('video/webm'))
      ? rawBlob
      : new Blob([rawBlob], { type: video.mimeType || 'video/mp4' });

  if (isLegacyBroken && finalBlob.size <= 44 * 1024 * 1024) {
    const params = new URLSearchParams({
      targetDuration: String(effectiveDuration),
      addMusicIfSilent: '1',
    });
    const res = await fetch(`/api/video/remux?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: finalBlob,
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Could not prepare full MP4 with audio.');
    }
    const finalized = await res.blob();
    if (finalized.size > 0) {
      finalBlob = new Blob([finalized], { type: 'video/mp4' });
    }
  }

  return finalBlob;
}

export function SavedVideosView({
  videos,
  reels = [],
  isLoading,
  youtubeChannel = null,
  youtubeConnecting = false,
  onConnectYouTube,
  onOpenPlatforms,
  onToggleKeep,
  onDelete,
  onEditInStudio,
  onOpenStudio,
}: SavedVideosViewProps) {
  const [filter, setFilter] = useState<'all' | 'kept' | 'unkept'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [readyDownloads, setReadyDownloads] = useState<Record<string, ReadyDownloadItem>>({});
  const [downloadTarget, setDownloadTarget] = useState<SavedVideoRecord | null>(null);
  const [downloadStatus, setDownloadStatus] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'ok' | 'err'>('ok');

  // Explicit YouTube Shorts upload confirmation dialog state
  const [uploadTarget, setUploadTarget] = useState<SavedVideoRecord | null>(null);
  const [shortTitle, setShortTitle] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [shortPrivacy, setShortPrivacy] = useState<YouTubePrivacyStatus>('unlisted');
  const [isUploadingShort, setIsUploadingShort] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadedUrls, setUploadedUrls] = useState<Record<string, string>>({});

  const counts = useMemo(
    () => ({
      all: videos.length,
      kept: videos.filter((v) => v.kept).length,
      unkept: videos.filter((v) => !v.kept).length,
    }),
    [videos]
  );

  const visibleVideos = useMemo(() => {
    if (filter === 'kept') return videos.filter((v) => v.kept);
    if (filter === 'unkept') return videos.filter((v) => !v.kept);
    return videos;
  }, [videos, filter]);

  const showToast = (msg: string, tone: 'ok' | 'err' = 'ok') => {
    setFeedbackTone(tone);
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 4200);
  };

  const handleToggleKeep = async (video: SavedVideoRecord) => {
    setBusyId(video.id);
    try {
      const next = !video.kept;
      await onToggleKeep(video.id, next);
      showToast(next ? 'Marked as kept.' : 'Moved back to unkept.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenDownloadModal = (video: SavedVideoRecord) => {
    setDownloadError('');
    setDownloadStatus('');
    setDownloadTarget(video);
  };

  const handleConfirmDownload = async (
    video: SavedVideoRecord,
    format: ExportVideoFormat,
    quality: ExportQuality
  ) => {
    setDownloadingId(video.id);
    setDownloadError('');
    const fmtMeta = getExportFormatMeta(format);
    setDownloadStatus(
      `Rendering ${fmtMeta.label} (${quality === 'hd' ? '1080p HD' : '720p'}) with motion & audio...`
    );
    try {
      const matchingReel = reels.find((r) => r.id === video.reelId);
      const item = await prepareStagedDownload(video, matchingReel, format, quality);
      if (!item) {
        const msg = 'Could not locate saved video file.';
        setDownloadError(msg);
        showToast(msg, 'err');
        return;
      }
      setReadyDownloads((prev) => ({ ...prev, [video.id]: item }));
      showToast(`Ready — click Download to save ${item.filename}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Download failed.';
      setDownloadError(msg);
      showToast(msg, 'err');
    } finally {
      setDownloadingId(null);
      setDownloadStatus('');
    }
  };

  const handleOpenUploadShort = (video: SavedVideoRecord) => {
    if (!youtubeChannel) {
      if (onConnectYouTube) {
        void onConnectYouTube();
      } else {
        onOpenPlatforms?.();
      }
      return;
    }
    setUploadError('');
    setShortTitle(video.title.slice(0, 90));
    setShortDescription('#Shorts');
    setShortPrivacy('unlisted');
    setUploadTarget(video);
  };

  const handleConfirmUploadShort = async () => {
    if (!uploadTarget || isUploadingShort) return;
    setIsUploadingShort(true);
    setUploadError('');
    try {
      const matchingReel = reels.find((r) => r.id === uploadTarget.reelId);
      const mp4Blob = await resolvePlayableMp4Blob(uploadTarget, matchingReel);
      if (!mp4Blob) {
        throw new Error('Could not read the saved video file.');
      }
      const result = await uploadYouTubeShort({
        videoBlob: mp4Blob,
        title: shortTitle,
        description: shortDescription,
        privacyStatus: shortPrivacy,
      });
      setUploadedUrls((prev) => ({ ...prev, [uploadTarget.id]: result.url }));
      setUploadTarget(null);
      showToast('Uploaded to YouTube Shorts.');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload to YouTube Shorts failed.');
    } finally {
      setIsUploadingShort(false);
    }
  };

  const handleConfirmDelete = async (video: SavedVideoRecord) => {
    setBusyId(video.id);
    try {
      await onDelete(video.id);
      setConfirmDeleteId(null);
      showToast('Deleted saved video.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            Saved videos
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Final edited videos saved in this browser. Keep favorites, download ready-to-post files, or delete anytime.
          </p>
        </div>
        {feedback && (
          <p
            className={`text-sm font-semibold flex items-center gap-1.5 ${
              feedbackTone === 'err' ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {feedbackTone === 'err' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {feedback}
          </p>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'kept', label: `Kept (${counts.kept})` },
              { id: 'unkept', label: `Unkept (${counts.unkept})` },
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
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 animate-pulse">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[420px] bg-slate-200/70 rounded-xl" />
          ))}
        </div>
      ) : visibleVideos.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Bookmark className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">
            {filter === 'kept'
              ? 'No kept videos yet'
              : filter === 'unkept'
                ? 'All saved videos are kept'
                : 'No saved videos yet'}
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {filter === 'all'
              ? 'Finish editing any reel in Studio and click Save video to store the final cut here.'
              : 'Switch back to All to see your other saved videos.'}
          </p>
          {filter === 'all' && (
            <button
              type="button"
              onClick={onOpenStudio}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" />
              Open Studio
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {visibleVideos.map((video) => (
            <SavedVideoCard
              key={video.id}
              video={video}
              matchingReel={reels.find((r) => r.id === video.reelId)}
              isConfirmingDelete={confirmDeleteId === video.id}
              isBusy={busyId === video.id}
              isDownloading={downloadingId === video.id}
              readyDownload={readyDownloads[video.id]}
              youtubeConnected={Boolean(youtubeChannel)}
              uploadedShortUrl={uploadedUrls[video.id]}
              onStartDelete={() => setConfirmDeleteId(video.id)}
              onCancelDelete={() => setConfirmDeleteId(null)}
              onConfirmDelete={() => void handleConfirmDelete(video)}
              onToggleKeep={() => void handleToggleKeep(video)}
              onEditInStudio={() => void onEditInStudio(video)}
              onDownload={() => handleOpenDownloadModal(video)}
              onOpenUploadShort={() => handleOpenUploadShort(video)}
            />
          ))}
        </div>
      )}

      {/* Explicit confirmation dialog before uploading a Short to YouTube */}
      {uploadTarget && youtubeChannel && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => {
            if (!isUploadingShort) setUploadTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="yt-upload-modal-title"
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="yt-upload-modal-title" className="text-lg font-bold text-slate-900">
                  Upload to YouTube Shorts
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Publishing to <span className="font-semibold text-slate-700">{youtubeChannel.title}</span>
                  {youtubeChannel.customUrl ? ` (${youtubeChannel.customUrl})` : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={isUploadingShort}
                onClick={() => setUploadTarget(null)}
                aria-label="Close upload dialog"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Title</span>
                <input
                  type="text"
                  value={shortTitle}
                  disabled={isUploadingShort}
                  onChange={(e) => setShortTitle(e.target.value.slice(0, 95))}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white text-slate-900"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Description</span>
                <textarea
                  rows={3}
                  value={shortDescription}
                  disabled={isUploadingShort}
                  onChange={(e) => setShortDescription(e.target.value.slice(0, 1000))}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white text-slate-900 resize-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Visibility</span>
                <select
                  value={shortPrivacy}
                  disabled={isUploadingShort}
                  onChange={(e) => setShortPrivacy(e.target.value as YouTubePrivacyStatus)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                >
                  <option value="unlisted">Unlisted (only people with link)</option>
                  <option value="private">Private (only you)</option>
                  <option value="public">Public (everyone on YouTube)</option>
                </select>
              </label>
            </div>

            {uploadError && (
              <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isUploadingShort}
                onClick={() => setUploadTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isUploadingShort || youtubeConnecting || !shortTitle.trim()}
                onClick={() => void handleConfirmUploadShort()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {isUploadingShort ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {isUploadingShort ? 'Uploading...' : 'Confirm upload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Format Picker Popup before downloading */}
      <DownloadFormatModal
        open={Boolean(downloadTarget)}
        title={downloadTarget?.title || 'Saved reel'}
        aspectRatioLabel={downloadTarget?.aspectRatio || '9:16'}
        durationSec={
          downloadTarget
            ? getEffectiveTargetDuration(
                downloadTarget,
                reels.find((r) => r.id === downloadTarget.reelId)
              )
            : 30
        }
        baseWidth={downloadTarget?.width || 720}
        baseHeight={downloadTarget?.height || 1280}
        defaultFormat="mp4"
        isProcessing={Boolean(downloadTarget && downloadingId === downloadTarget.id)}
        statusText={downloadStatus}
        errorText={downloadError}
        readyItem={downloadTarget ? readyDownloads[downloadTarget.id] ?? null : null}
        onClearReady={() => {
          if (!downloadTarget) return;
          setReadyDownloads((prev) => {
            const next = { ...prev };
            delete next[downloadTarget.id];
            return next;
          });
        }}
        onClose={() => {
          if (!downloadingId) setDownloadTarget(null);
        }}
        onConfirm={(format, quality) => {
          if (downloadTarget) {
            void handleConfirmDownload(downloadTarget, format, quality);
          }
        }}
      />
    </div>
  );
}
