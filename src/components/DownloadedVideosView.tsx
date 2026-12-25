import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Film,
  FolderDown,
  Link2,
  Loader2,
  Paperclip,
  RefreshCw,
  Scissors,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  captureVideoMetadataAndThumbnail,
  formatFileSize,
  getDownloadedVideoBlob,
  getVideoExtension,
  type DownloadedVideoRecord,
} from '../lib/savedVideosStore';
import {
  getExportFormatMeta,
  renderCardViaServer,
  renderReelViaServer,
  type ExportVideoFormat,
} from '../lib/videoRender';
import { stageAndDownloadBlob, type ReadyDownloadItem } from '../lib/download';
import { formatTimecode } from '../lib/validation';
import {
  DownloadFormatModal,
  resolveExportDimensions,
  type ExportQuality,
} from './DownloadFormatModal';

interface DownloadedVideosViewProps {
  videos: DownloadedVideoRecord[];
  ownerId: string;
  isLoading: boolean;
  onSaveDownloadedVideo: (record: DownloadedVideoRecord, blob: Blob) => Promise<void> | void;
  onDeleteDownloadedVideo: (id: string) => Promise<void> | void;
  onUseForShorts: (video: DownloadedVideoRecord) => Promise<void> | void;
  onOpenStudio: () => void;
}

type FilterMode = 'all' | 'upload' | 'youtube';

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

function buildDownloadFilename(video: DownloadedVideoRecord, ext: string): string {
  const slug =
    video.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'downloaded-video';
  return `${slug}.${ext}`;
}

interface DownloadedVideoCardProps {
  video: DownloadedVideoRecord;
  isConfirmingDelete: boolean;
  isOpeningShorts: boolean;
  isAttaching: boolean;
  onStartDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onUseForShorts: () => void;
  onDownload: () => void;
  onAttachFile: (file: File) => void;
  onRebuildYouTubeMp4: () => Promise<void>;
}

function DownloadedVideoCard({
  video,
  isConfirmingDelete,
  isOpeningShorts,
  isAttaching,
  onStartDelete,
  onCancelDelete,
  onConfirmDelete,
  onUseForShorts,
  onDownload,
  onAttachFile,
  onRebuildYouTubeMp4,
}: DownloadedVideoCardProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'local' | 'youtube'>('local');
  const [loadError, setLoadError] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const autoRepairedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isUnattachedYouTube =
    video.sourceType === 'youtube' && !video.hasOriginalMedia && Boolean(video.youtubeVideoId);

  const triggerRepair = React.useCallback(async () => {
    if (!isUnattachedYouTube || isRepairing) return;
    setIsRepairing(true);
    setLoadError(false);
    try {
      await onRebuildYouTubeMp4();
    } catch {
      setLoadError(true);
    } finally {
      setIsRepairing(false);
    }
  }, [isUnattachedYouTube, isRepairing, onRebuildYouTubeMp4]);

  const triggerRepairRef = useRef(triggerRepair);
  triggerRepairRef.current = triggerRepair;

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setLoadError(false);
    void getDownloadedVideoBlob(video.id)
      .then((blob) => {
        if (!active) return;
        if (!blob || blob.size === 0) {
          if (isUnattachedYouTube && !autoRepairedRef.current) {
            autoRepairedRef.current = true;
            void triggerRepairRef.current();
          } else {
            setLoadError(true);
          }
          return;
        }
        const mime = (blob.type || video.mimeType || 'video/mp4').toLowerCase();
        const typedBlob = new Blob([blob], {
          type: mime.includes('webm')
            ? 'video/webm'
            : mime.includes('quicktime') || mime.includes('mov')
              ? 'video/quicktime'
              : 'video/mp4',
        });
        objectUrl = URL.createObjectURL(typedBlob);
        setPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (!active) return;
        if (isUnattachedYouTube && !autoRepairedRef.current) {
          autoRepairedRef.current = true;
          void triggerRepairRef.current();
        } else {
          setPreviewUrl(null);
          setLoadError(true);
        }
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [video.id, video.updatedAt, video.mimeType, isUnattachedYouTube]);

  const aspectRatioCss =
    video.height > video.width * 1.15
      ? '9 / 16'
      : Math.abs(video.width - video.height) < 32
        ? '1 / 1'
        : '16 / 9';

  return (
    <article className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs flex flex-col">
      {/* Preview Area */}
      <div className="relative bg-slate-950 w-full aspect-video overflow-hidden">
        {isUnattachedYouTube && previewMode === 'youtube' && video.youtubeVideoId ? (
          <iframe
            src={`https://www.youtube.com/embed/${video.youtubeVideoId}?rel=0`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        ) : isRepairing ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-200 text-xs bg-slate-950">
            <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
            <span>Rebuilding MP4 with video &amp; sound...</span>
          </div>
        ) : previewUrl && !loadError ? (
          <video
            key={previewUrl}
            src={previewUrl}
            poster={video.thumbnailUrl || undefined}
            controls
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              e.currentTarget.muted = false;
              if (e.currentTarget.volume === 0) e.currentTarget.volume = 1;
            }}
            onError={() => {
              if (isUnattachedYouTube && !autoRepairedRef.current) {
                autoRepairedRef.current = true;
                void triggerRepair();
              } else {
                setLoadError(true);
              }
            }}
            className="w-full h-full object-contain bg-slate-950"
            style={{ maxHeight: aspectRatioCss === '9 / 16' ? '260px' : undefined }}
          />
        ) : loadError ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 text-xs px-4 text-center">
            <Film className="w-6 h-6 text-slate-500" />
            <span>Could not play saved video</span>
            {isUnattachedYouTube && (
              <button
                type="button"
                onClick={() => void triggerRepair()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Rebuild MP4
              </button>
            )}
          </div>
        ) : video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-500">
            <Film className="w-8 h-8" />
          </div>
        )}

        {/* Source label */}
        <span
          className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wide uppercase shadow-sm ${
            video.sourceType === 'youtube' && !video.hasOriginalMedia
              ? 'bg-red-600 text-white'
              : 'bg-slate-900/85 text-white'
          }`}
        >
          {video.sourceType === 'youtube'
            ? video.hasOriginalMedia
              ? 'YouTube · Original attached'
              : 'YouTube import'
            : 'Uploaded video'}
        </span>

        {/* Duration badge */}
        <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono tabular-nums text-white">
          {formatTimecode(video.durationSec)}
        </span>

        {/* Preview mode toggle for unattached YouTube entries */}
        {isUnattachedYouTube && (
          <div className="absolute bottom-2.5 left-2.5 inline-flex rounded-md overflow-hidden bg-black/75 p-0.5 text-[10px] font-semibold">
            <button
              type="button"
              onClick={() => setPreviewMode('local')}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                previewMode === 'local' ? 'bg-white text-slate-900' : 'text-white/80 hover:text-white'
              }`}
            >
              Saved MP4
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('youtube')}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                previewMode === 'youtube' ? 'bg-red-600 text-white' : 'text-white/80 hover:text-white'
              }`}
            >
              YouTube
            </button>
          </div>
        )}
      </div>

      {/* Details */}
      <div className="p-4 flex-1 flex flex-col gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
            {video.title}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
            <span className="font-mono">
              {video.width}×{video.height}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{formatFileSize(video.fileSizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatSavedDate(video.createdAt)}</span>
            {video.channelName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[140px]">{video.channelName}</span>
              </>
            )}
          </div>
        </div>

        {/* Honest note & upgrade CTA for unattached YouTube videos */}
        {isUnattachedYouTube && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 space-y-1.5">
            <p className="leading-snug">
              Saved with YouTube thumbnail, captions &amp; studio motion MP4 (direct YouTube stream downloads are not supported). Attach your original file for real footage &amp; sound.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onAttachFile(file);
                }}
              />
              <button
                type="button"
                disabled={isAttaching}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md bg-amber-600 hover:bg-amber-700 text-white cursor-pointer transition-colors disabled:opacity-60"
              >
                {isAttaching ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Paperclip className="w-3 h-3" />
                )}
                {isAttaching ? 'Attaching...' : 'Attach original file'}
              </button>
              {video.youtubeUrl && video.youtubeUrl.startsWith('https://www.youtube.com/watch?v=') && (
                <a
                  href={video.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 hover:text-amber-950"
                >
                  Open on YouTube
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}

        {/* Transcript pill/status */}
        {video.transcript && video.transcript.trim().length > 10 && (
          <p className="text-[11px] text-slate-600 line-clamp-2 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
            <span className="font-semibold text-slate-700">Captions ready: </span>
            {video.transcript}
          </p>
        )}

        {/* Actions */}
        <div className="mt-auto pt-1 flex items-center gap-2">
          <button
            type="button"
            disabled={isOpeningShorts}
            onClick={onUseForShorts}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {isOpeningShorts ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Scissors className="w-3.5 h-3.5" />
            )}
            {isOpeningShorts ? 'Opening...' : 'Open in studio'}
          </button>

          <button
            type="button"
            onClick={onDownload}
            title="Download video"
            aria-label="Download video"
            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Download</span>
          </button>

          {isConfirmingDelete ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={onConfirmDelete}
                className="px-2 py-2 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={onCancelDelete}
                className="px-2 py-2 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                No
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onStartDelete}
              title="Delete video"
              aria-label="Delete video"
              className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function DownloadedVideosView({
  videos,
  ownerId,
  isLoading,
  onSaveDownloadedVideo,
  onDeleteDownloadedVideo,
  onUseForShorts,
  onOpenStudio,
}: DownloadedVideosViewProps) {
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isFetchingYouTube, setIsFetchingYouTube] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [attachingId, setAttachingId] = useState<string | null>(null);

  // Download format modal state
  const [downloadTarget, setDownloadTarget] = useState<DownloadedVideoRecord | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [readyItem, setReadyItem] = useState<ReadyDownloadItem | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    const upload = videos.filter((v) => v.sourceType === 'upload').length;
    const youtube = videos.filter((v) => v.sourceType === 'youtube').length;
    return { all: videos.length, upload, youtube };
  }, [videos]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((v) => {
      if (filterMode !== 'all' && v.sourceType !== filterMode) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        (v.channelName || '').toLowerCase().includes(q) ||
        (v.fileName || '').toLowerCase().includes(q)
      );
    });
  }, [videos, filterMode, searchQuery]);

  const handleGetYouTubeVideo = async () => {
    const trimmed = youtubeUrl.trim();
    if (!trimmed) {
      setErrorMessage('Paste a YouTube video URL first.');
      return;
    }

    setErrorMessage('');
    setStatusMessage('Fetching YouTube video details and captions...');
    setIsFetchingYouTube(true);

    try {
      const res = await fetch('/api/youtube/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await res.json()) as {
        videoId?: string;
        canonicalUrl?: string;
        title?: string;
        author?: string;
        thumbnailUrl?: string;
        durationSec?: number;
        transcript?: string;
        warning?: string;
        error?: string;
      };

      if (!res.ok || !data.videoId) {
        throw new Error(data.error || 'Could not fetch that YouTube video.');
      }

      const title = data.title || `YouTube Video (${data.videoId})`;
      const thumbUrl =
        data.thumbnailUrl || `https://i.ytimg.com/vi/${data.videoId}/hqdefault.jpg`;
      const sourceDur = Math.max(10, Math.min(30, Math.round(data.durationSec || 30)));
      const nowIso = new Date().toISOString();

      setStatusMessage('Building playable MP4 video card with audio...');

      const rendered = await renderCardViaServer({
        thumbnailUrl: thumbUrl,
        width: 1280,
        height: 720,
        durationSec: sourceDur,
        focalX: 50,
        focalY: 45,
        videoScale: 100,
        fitMode: 'contain_blur',
        burnCaptions: false,
        format: 'mp4',
      });

      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || data.videoId;
      const record: DownloadedVideoRecord = {
        id: `dl_yt_${data.videoId}`,
        ownerId,
        title,
        sourceType: 'youtube',
        fileName: `${slug}.mp4`,
        mimeType: rendered.mimeType,
        fileSizeBytes: rendered.blob.size,
        durationSec: rendered.durationSec,
        width: rendered.width,
        height: rendered.height,
        thumbnailUrl: thumbUrl,
        youtubeUrl: data.canonicalUrl || `https://www.youtube.com/watch?v=${data.videoId}`,
        youtubeVideoId: data.videoId,
        channelName: data.author || 'YouTube',
        transcript: (data.transcript || '').slice(0, 14000),
        hasOriginalMedia: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await onSaveDownloadedVideo(record, rendered.blob);
      setYoutubeUrl('');
      setStatusMessage(
        `"${title}" saved to Import & Downloaded video. Click "Open in studio" to create reels, or attach the original file for real audio & footage.`
      );
    } catch (err) {
      setStatusMessage('');
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save that YouTube video.'
      );
    } finally {
      setIsFetchingYouTube(false);
    }
  };

  const handleUploadOfflineFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage('');
    setStatusMessage(`Saving "${file.name}" to Import & Downloaded video...`);
    setIsUploadingFile(true);

    try {
      const meta = await captureVideoMetadataAndThumbnail(file);
      const nowIso = new Date().toISOString();
      const title =
        file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim() || file.name;

      const record: DownloadedVideoRecord = {
        id: `dl_up_${Date.now()}`,
        ownerId,
        title,
        sourceType: 'upload',
        fileName: file.name,
        mimeType: file.type || 'video/mp4',
        fileSizeBytes: file.size,
        durationSec: meta.durationSec || 30,
        width: meta.width || 1280,
        height: meta.height || 720,
        thumbnailUrl: meta.thumbnailUrl,
        hasOriginalMedia: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await onSaveDownloadedVideo(record, file);
      setStatusMessage(`"${title}" saved to Import & Downloaded video. Click "Open in studio" to create reels.`);
    } catch (err) {
      setStatusMessage('');
      setErrorMessage(err instanceof Error ? err.message : 'Could not save uploaded video.');
    } finally {
      setIsUploadingFile(false);
    }
  };

  const handleAttachOriginalToYouTube = async (video: DownloadedVideoRecord, file: File) => {
    setErrorMessage('');
    setStatusMessage('');
    setAttachingId(video.id);

    try {
      const meta = await captureVideoMetadataAndThumbnail(file);
      const updatedRecord: DownloadedVideoRecord = {
        ...video,
        fileName: file.name,
        mimeType: file.type || 'video/mp4',
        fileSizeBytes: file.size,
        durationSec: meta.durationSec || video.durationSec,
        width: meta.width || video.width,
        height: meta.height || video.height,
        thumbnailUrl: meta.thumbnailUrl || video.thumbnailUrl,
        hasOriginalMedia: true,
        updatedAt: new Date().toISOString(),
      };
      await onSaveDownloadedVideo(updatedRecord, file);
      setStatusMessage(
        `Original file attached to "${video.title}". Full video & audio are now ready for shorts and export.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not attach video file.');
    } finally {
      setAttachingId(null);
    }
  };

  const handleRebuildYouTubeMp4 = async (video: DownloadedVideoRecord) => {
    const targetDur = Math.max(10, Math.min(30, Math.round(video.durationSec || 30)));
    const thumbUrl =
      video.thumbnailUrl ||
      (video.youtubeVideoId ? `https://i.ytimg.com/vi/${video.youtubeVideoId}/hqdefault.jpg` : '');
    const rendered = await renderCardViaServer({
      thumbnailUrl: thumbUrl,
      width: 1280,
      height: 720,
      durationSec: targetDur,
      focalX: 50,
      focalY: 45,
      videoScale: 100,
      fitMode: 'contain_blur',
      burnCaptions: false,
      format: 'mp4',
    });
    const updatedRecord: DownloadedVideoRecord = {
      ...video,
      mimeType: 'video/mp4',
      fileSizeBytes: rendered.blob.size,
      durationSec: rendered.durationSec,
      width: rendered.width,
      height: rendered.height,
      updatedAt: new Date().toISOString(),
    };
    await onSaveDownloadedVideo(updatedRecord, rendered.blob);
  };

  const handleConfirmDownload = async (format: ExportVideoFormat, quality: ExportQuality) => {
    if (!downloadTarget) return;
    setIsDownloading(true);
    setDownloadError('');
    setReadyItem(null);

    const fmtMeta = getExportFormatMeta(format);
    const filename = buildDownloadFilename(downloadTarget, fmtMeta.ext);

    try {
      const storedBlob = await getDownloadedVideoBlob(downloadTarget.id);
      const storedExt = getVideoExtension(downloadTarget.mimeType);
      const dims = resolveExportDimensions(
        downloadTarget.width || 1280,
        downloadTarget.height || 720,
        quality
      );

      // If user has an original file and wants the same format at standard quality, save exact original file cleanly.
      if (
        storedBlob &&
        downloadTarget.hasOriginalMedia &&
        format === storedExt &&
        quality === 'standard'
      ) {
        setDownloadStatus(`Preparing ${fmtMeta.label} file...`);
        const item = await stageAndDownloadBlob(storedBlob, filename);
        setReadyItem({
          ...item,
          durationSec: downloadTarget.durationSec,
          hasAudio: true,
        });
        setDownloadStatus('');
        return;
      }

      if (downloadTarget.hasOriginalMedia && storedBlob) {
        setDownloadStatus(`Converting to ${fmtMeta.label} (${dims.width}×${dims.height})...`);
        const rendered = await renderReelViaServer({
          sourceBlob: storedBlob,
          width: dims.width,
          height: dims.height,
          startSec: 0,
          durationSec: Math.max(1, Math.min(120, downloadTarget.durationSec || 30)),
          focalX: 50,
          focalY: 45,
          videoScale: 100,
          fitMode: 'contain_blur',
          audioPreset: 'off',
          burnCaptions: false,
          format,
        });
        const item = await stageAndDownloadBlob(rendered.blob, filename);
        setReadyItem({
          ...item,
          durationSec: rendered.durationSec,
          hasAudio: rendered.hasAudio,
        });
        setDownloadStatus('');
        return;
      }

      // Unattached YouTube import: re-render in chosen format & resolution with smooth motion + audio.
      setDownloadStatus(`Rendering ${fmtMeta.label} (${dims.width}×${dims.height}) with audio...`);
      const rendered = await renderCardViaServer({
        thumbnailUrl: downloadTarget.thumbnailUrl,
        width: dims.width,
        height: dims.height,
        durationSec: Math.max(5, Math.min(60, downloadTarget.durationSec || 30)),
        focalX: 50,
        focalY: 45,
        videoScale: 100,
        fitMode: 'contain_blur',
        burnCaptions: false,
        format,
      });
      const item = await stageAndDownloadBlob(rendered.blob, filename);
      setReadyItem({
        ...item,
        durationSec: rendered.durationSec,
        hasAudio: rendered.hasAudio,
      });
      setDownloadStatus('');
    } catch (err) {
      setDownloadStatus('');
      const rawMsg = err instanceof Error ? err.message : 'Download failed.';
      if (rawMsg.includes('75 MB') && downloadTarget.hasOriginalMedia) {
        const origExt = getVideoExtension(downloadTarget.mimeType).toUpperCase();
        setDownloadError(
          `${rawMsg} Choose ${origExt} at 720p Standard to download your original file directly.`
        );
      } else {
        setDownloadError(rawMsg);
      }
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Import &amp; Downloaded video
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Paste a YouTube link or upload an offline video from your PC. Click &ldquo;Open in studio&rdquo; on any video to create reels.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenStudio}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
        >
          <Scissors className="w-3.5 h-3.5" />
          Open Studio
        </button>
      </div>

      {/* Add Video Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* YouTube URL Import */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Get video from YouTube URL</h2>
              <p className="text-xs text-slate-500">
                Fetches thumbnail, captions &amp; saves a ready-to-edit MP4 here
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleGetYouTubeVideo();
                }
              }}
              placeholder="https://www.youtube.com/watch?v=..."
              aria-label="YouTube video URL"
              className="flex-1 min-w-0 px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
            <button
              type="button"
              disabled={isFetchingYouTube || isUploadingFile}
              onClick={() => void handleGetYouTubeVideo()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {isFetchingYouTube ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderDown className="w-4 h-4" />
              )}
              {isFetchingYouTube ? 'Getting video...' : 'Get video'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-snug">
            Direct raw YouTube stream downloads are restricted. You can attach your own downloaded file on any saved YouTube item to use the original footage and audio.
          </p>
        </div>

        {/* Upload Offline Video */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Upload from your PC</h2>
              <p className="text-xs text-slate-500">
                Save offline MP4, MOV, WebM, MKV or AVI locally
              </p>
            </div>
          </div>

          <input
            ref={uploadInputRef}
            type="file"
            accept="video/*"
            onChange={(e) => void handleUploadOfflineFile(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={isUploadingFile || isFetchingYouTube}
            onClick={() => uploadInputRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl disabled:opacity-60 cursor-pointer transition-colors"
          >
            {isUploadingFile ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            {isUploadingFile ? 'Saving video...' : 'Upload Video'}
          </button>
          <p className="text-[11px] text-slate-500 leading-snug">
            Stored directly in your browser so you can open it in Studio for reel creation anytime.
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {statusMessage && (
        <div className="flex items-center gap-2.5 rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-800">
          {isFetchingYouTube || isUploadingFile ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0 text-blue-600" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-blue-600" />
          )}
          <span className="font-medium">{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'upload', label: `Uploaded (${counts.upload})` },
              { id: 'youtube', label: `YouTube (${counts.youtube})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search videos..."
            aria-label="Search downloaded videos"
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>
      </div>

      {/* Video Grid */}
      {isLoading ? (
        <div className="flex items-center justify-center py-20 text-slate-500 text-sm gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading downloaded videos...
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 px-6 py-14 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <FolderDown className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {videos.length === 0 ? 'No downloaded videos yet' : 'No matching videos'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {videos.length === 0
                ? 'Paste a YouTube link and press "Get video", or upload an offline video from your PC. It will appear right here ready to open in Studio.'
                : 'Try clearing your search or switching filter tabs.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredVideos.map((video) => (
            <DownloadedVideoCard
              key={video.id}
              video={video}
              isConfirmingDelete={confirmDeleteId === video.id}
              isOpeningShorts={openingId === video.id}
              isAttaching={attachingId === video.id}
              onStartDelete={() => setConfirmDeleteId(video.id)}
              onCancelDelete={() => setConfirmDeleteId(null)}
              onConfirmDelete={() => {
                setConfirmDeleteId(null);
                void onDeleteDownloadedVideo(video.id);
              }}
              onUseForShorts={() => {
                setErrorMessage('');
                setOpeningId(video.id);
                Promise.resolve(onUseForShorts(video))
                  .catch((err) => {
                    setErrorMessage(
                      err instanceof Error ? err.message : 'Could not open that video in Studio.'
                    );
                  })
                  .finally(() => setOpeningId(null));
              }}
              onDownload={() => {
                setDownloadTarget(video);
                setDownloadError('');
                setDownloadStatus('');
                setReadyItem(null);
              }}
              onAttachFile={(file) => void handleAttachOriginalToYouTube(video, file)}
              onRebuildYouTubeMp4={() => handleRebuildYouTubeMp4(video)}
            />
          ))}
        </div>
      )}

      {/* Format Picker Download Modal */}
      {downloadTarget && (
        <DownloadFormatModal
          open={Boolean(downloadTarget)}
          title={downloadTarget.title}
          aspectRatioLabel={`${downloadTarget.width}×${downloadTarget.height}`}
          durationSec={downloadTarget.durationSec}
          baseWidth={downloadTarget.width || 1280}
          baseHeight={downloadTarget.height || 720}
          defaultFormat={getVideoExtension(downloadTarget.mimeType)}
          isProcessing={isDownloading}
          statusText={downloadStatus}
          errorText={downloadError}
          readyItem={readyItem}
          onClose={() => {
            if (!isDownloading) {
              setDownloadTarget(null);
              setReadyItem(null);
              setDownloadError('');
              setDownloadStatus('');
            }
          }}
          onClearReady={() => setReadyItem(null)}
          onConfirm={handleConfirmDownload}
        />
      )}
    </div>
  );
}
