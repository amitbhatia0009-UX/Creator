const HIDDEN_CAPTIONS_KEY = 'cadence_hidden_captions_ids';

export function readHiddenCaptionIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(HIDDEN_CAPTIONS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export function writeHiddenCaptionIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(HIDDEN_CAPTIONS_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore storage errors
  }
}

export function isReelCaptionsVisible(reelId: string): boolean {
  if (!reelId) return true;
  return !readHiddenCaptionIds().has(reelId);
}

export function setReelCaptionsVisible(reelId: string, visible: boolean): Set<string> {
  const next = readHiddenCaptionIds();
  if (visible) {
    next.delete(reelId);
  } else {
    next.add(reelId);
  }
  writeHiddenCaptionIds(next);
  return next;
}
