/**
 * Reliably triggers browser file downloads across desktop browsers and sandboxed iframes.
 *
 * Why this uses server-side staging first:
 * - In preview iframes and Chromium after async work (IndexedDB reads, FFmpeg renders,
 *   canvas encoding), programmatic `<a href="blob:..." download>` clicks are frequently
 *   silently ignored once transient user activation expires.
 * - Staging bytes via POST /api/downloads/stage returns a real same-origin HTTP URL served
 *   with `Content-Disposition: attachment`, which works both automatically AND via a direct
 *   user click in the DownloadTray fallback button.
 */

export interface ReadyDownloadItem {
  id: string;
  filename: string;
  url: string;
  sizeBytes: number;
  contentType: string;
  isServerUrl: boolean;
  durationSec?: number;
  hasAudio?: boolean;
  createdAt: number;
  expiresAt: number;
}

type Listener = (items: ReadyDownloadItem[]) => void;

const MAX_STAGE_BYTES = 48 * 1024 * 1024;
const BLOB_REVOKE_DELAY_MS = 5 * 60 * 1000;
const MAX_VISIBLE_ITEMS = 10;

let readyItems: ReadyDownloadItem[] = [];
const listeners = new Set<Listener>();
const blobCleanupTimers = new Map<string, number>();

function emitChange(): void {
  const snapshot = [...readyItems];
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function subscribeReadyDownloads(listener: Listener): () => void {
  listeners.add(listener);
  listener([...readyItems]);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissReadyDownload(id: string): void {
  const target = readyItems.find((item) => item.id === id);
  readyItems = readyItems.filter((item) => item.id !== id);
  if (target && !target.isServerUrl) {
    const timer = blobCleanupTimers.get(id);
    if (timer) window.clearTimeout(timer);
    blobCleanupTimers.delete(id);
    URL.revokeObjectURL(target.url);
  }
  emitChange();
}

function registerReadyDownload(item: ReadyDownloadItem): void {
  const now = Date.now();
  const active = readyItems.filter((existing) => existing.expiresAt > now && existing.filename !== item.filename);
  readyItems = [item, ...active].slice(0, MAX_VISIBLE_ITEMS);
  emitChange();
}

function triggerAnchorDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();

  window.setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 300);
}

function inferMimeType(blob: Blob, filename: string): string {
  const raw = (blob.type || '').trim().toLowerCase();
  if (raw) return raw.split(';')[0].trim();
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.avi')) return 'video/x-msvideo';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.eps')) return 'application/postscript';
  if (lower.endsWith('.srt') || lower.endsWith('.txt')) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

export async function stageAndDownloadBlob(
  blob: Blob,
  filename: string,
  options?: { autoTrigger?: boolean }
): Promise<ReadyDownloadItem> {
  const safeName = filename.trim() || 'download';
  const contentType = inferMimeType(blob, safeName);

  if (blob.size > 0 && blob.size <= MAX_STAGE_BYTES) {
    try {
      const params = new URLSearchParams({
        filename: safeName,
        mime: contentType,
      });
      const res = await fetch(`/api/downloads/stage?${params.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: blob,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          token: string;
          downloadUrl: string;
          filename: string;
          contentType: string;
          size: number;
          expiresAt: number;
        };
        const item: ReadyDownloadItem = {
          id: data.token,
          filename: data.filename || safeName,
          url: data.downloadUrl,
          sizeBytes: data.size || blob.size,
          contentType: data.contentType || contentType,
          isServerUrl: true,
          createdAt: Date.now(),
          expiresAt: data.expiresAt || Date.now() + 10 * 60 * 1000,
        };
        registerReadyDownload(item);
        if (options?.autoTrigger) {
          triggerAnchorDownload(item.url, item.filename);
        }
        return item;
      }
    } catch (err) {
      console.warn('Server download staging failed, falling back to blob URL:', err);
    }
  }

  // Fallback for very large files (>48MB) or offline mode
  const objectUrl = URL.createObjectURL(blob);
  const id = `blob_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const item: ReadyDownloadItem = {
    id,
    filename: safeName,
    url: objectUrl,
    sizeBytes: blob.size,
    contentType,
    isServerUrl: false,
    createdAt: Date.now(),
    expiresAt: Date.now() + BLOB_REVOKE_DELAY_MS,
  };
  const timer = window.setTimeout(() => {
    blobCleanupTimers.delete(id);
    URL.revokeObjectURL(objectUrl);
    readyItems = readyItems.filter((existing) => existing.id !== id);
    emitChange();
  }, BLOB_REVOKE_DELAY_MS);
  blobCleanupTimers.set(id, timer);

  registerReadyDownload(item);
  if (options?.autoTrigger) {
    triggerAnchorDownload(item.url, item.filename);
  }
  return item;
}

export function registerStagedDownload(input: {
  id: string;
  filename: string;
  url: string;
  sizeBytes: number;
  contentType?: string;
  durationSec?: number;
  hasAudio?: boolean;
  expiresAt?: number;
  autoTrigger?: boolean;
}): ReadyDownloadItem {
  const item: ReadyDownloadItem = {
    id: input.id,
    filename: input.filename.trim() || 'download.mp4',
    url: input.url,
    sizeBytes: input.sizeBytes,
    contentType: input.contentType || 'video/mp4',
    isServerUrl: true,
    durationSec: input.durationSec,
    hasAudio: input.hasAudio,
    createdAt: Date.now(),
    expiresAt: input.expiresAt || Date.now() + 10 * 60 * 1000,
  };
  registerReadyDownload(item);
  if (input.autoTrigger) {
    triggerAnchorDownload(item.url, item.filename);
  }
  return item;
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  void stageAndDownloadBlob(blob, filename, { autoTrigger: false });
}
