import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  HEX_REGEX,
  sanitizeCaptionStyle,
  sanitizeCaptions,
  sanitizeDate,
  sanitizeId,
  sanitizePlatforms,
  sanitizeText,
  sanitizeTime,
  utf8ByteLength,
} from './validation';
import type {
  BrandTemplate,
  LongVideoProject,
  PlatformConnection,
  ReelRecord,
} from '../types';
import { createDefaultPlatforms, createSampleProjects, createSampleReels } from '../data/seedData';

function toIsoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/profile/info`;
  const ref = doc(db, 'users', user.uid, 'profile', 'info');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName: sanitizeText(user.displayName || user.email?.split('@')[0] || 'Creator', 120),
        email: sanitizeText(user.email || 'creator@local.invalid', 200),
        photoURL: sanitizeText(user.photoURL || '', 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: sanitizeText(user.displayName || snap.data().displayName || 'Creator', 120),
        photoURL: sanitizeText(user.photoURL || '', 500),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserWorkspace(uid: string): Promise<{
  projects: LongVideoProject[];
  reels: ReelRecord[];
  platforms: PlatformConnection[];
}> {
  const projectsPath = `users/${uid}/projects`;
  const reelsPath = `users/${uid}/reels`;
  const platformsPath = `users/${uid}/platforms`;

  let projects: LongVideoProject[] = [];
  let reels: ReelRecord[] = [];
  let platforms: PlatformConnection[] = [];

  try {
    const pSnap = await getDocs(
      query(collection(db, projectsPath), where('ownerId', '==', uid), limit(25))
    );
    projects = pSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        title: String(data.title || 'Untitled video'),
        sourceType: data.sourceType === 'upload' || data.sourceType === 'sample' ? data.sourceType : 'transcript',
        durationSec: Number(data.durationSec || 600),
        transcript: String(data.transcript || ''),
        thumbnailUrl: String(data.thumbnailUrl || ''),
        reelCount: Number(data.reelCount || 0),
        createdAt: toIsoOrNull(data.createdAt),
        updatedAt: toIsoOrNull(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, projectsPath);
  }

  try {
    const rSnap = await getDocs(
      query(collection(db, reelsPath), where('ownerId', '==', uid), limit(60))
    );
    reels = rSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        projectId: String(data.projectId || 'proj_default'),
        title: String(data.title || 'Untitled reel'),
        hook: String(data.hook || ''),
        description: String(data.description || ''),
        startSec: Number(data.startSec || 0),
        endSec: Number(data.endSec || 30),
        durationSec: Number(data.durationSec || 30),
        thumbnailUrl: String(data.thumbnailUrl || ''),
        status:
          data.status === 'pending_approval' ||
          data.status === 'approved' ||
          data.status === 'published'
            ? data.status
            : 'draft',
        scheduledDate: sanitizeDate(String(data.scheduledDate || '')),
        scheduledTime: sanitizeTime(String(data.scheduledTime || '12:00')),
        platforms: sanitizePlatforms(data.platforms),
        approvalGranted: Boolean(data.approvalGranted),
        reviewNote: String(data.reviewNote || ''),
        captionStyle: sanitizeCaptionStyle(data.captionStyle || {}),
        captions: Array.isArray(data.captions) ? data.captions : [],
        views: Number(data.views || 0),
        likes: Number(data.likes || 0),
        comments: Number(data.comments || 0),
        shares: Number(data.shares || 0),
        watchRate: Number(data.watchRate || 0),
        createdAt: toIsoOrNull(data.createdAt),
        updatedAt: toIsoOrNull(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, reelsPath);
  }

  try {
    const cSnap = await getDocs(
      query(collection(db, platformsPath), where('ownerId', '==', uid), limit(10))
    );
    platforms = cSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        platform: data.platform,
        handle: String(data.handle || ''),
        connected: Boolean(data.connected),
        requireApproval: Boolean(data.requireApproval),
        defaultHashtags: String(data.defaultHashtags || ''),
        updatedAt: toIsoOrNull(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, platformsPath);
  }

  return { projects, reels, platforms };
}

const pendingReelCreates = new Map<string, Promise<void>>();

function toFiniteNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function getFirestoreErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || '');
  }
  return '';
}

function buildReelCreatePayload(uid: string, reel: ReelRecord) {
  const startSec = Math.max(0, Math.min(86399, Math.round(toFiniteNumber(reel.startSec, 0))));
  const durationSec = Math.max(5, Math.min(600, Math.round(toFiniteNumber(reel.durationSec, 30))));
  const endSec = Math.max(
    startSec + 1,
    Math.min(86400, Math.round(toFiniteNumber(reel.endSec, startSec + durationSec)))
  );
  const safeStatus =
    reel.status === 'approved' || reel.status === 'published'
      ? reel.approvalGranted
        ? reel.status
        : 'pending_approval'
      : reel.status === 'pending_approval'
        ? 'pending_approval'
        : 'draft';

  return {
    ownerId: uid,
    projectId: sanitizeId(reel.projectId, 'proj'),
    title: sanitizeText(reel.title, 140) || 'Untitled reel',
    hook: sanitizeText(reel.hook, 240),
    description: sanitizeText(reel.description, 1200),
    startSec,
    endSec,
    durationSec,
    thumbnailUrl: sanitizeText(reel.thumbnailUrl, 500),
    status: safeStatus,
    scheduledDate: sanitizeDate(reel.scheduledDate),
    scheduledTime: sanitizeTime(reel.scheduledTime),
    platforms: sanitizePlatforms(reel.platforms),
    approvalGranted: Boolean(reel.approvalGranted),
    reviewNote: sanitizeText(reel.reviewNote, 400),
    captionStyle: sanitizeCaptionStyle(reel.captionStyle),
    captions: sanitizeCaptions(Array.isArray(reel.captions) ? reel.captions : [], durationSec),
    views: Math.max(0, Math.round(toFiniteNumber(reel.views, 0))),
    likes: Math.max(0, Math.round(toFiniteNumber(reel.likes, 0))),
    comments: Math.max(0, Math.round(toFiniteNumber(reel.comments, 0))),
    shares: Math.max(0, Math.round(toFiniteNumber(reel.shares, 0))),
    watchRate: Math.max(0, Math.min(100, Math.round(toFiniteNumber(reel.watchRate, 0)))),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

async function waitForPendingReelCreate(uid: string, reelId: string): Promise<void> {
  const key = `${uid}/${reelId}`;
  const pending = pendingReelCreates.get(key);
  if (pending) {
    await pending.catch(() => {
      // If initial batch create failed, update fallback will inspect and recreate the doc
    });
  }
}

const VALID_REEL_STATUSES = ['draft', 'pending_approval', 'approved', 'published'];
const VALID_PLATFORMS_LIST = ['facebook', 'mojo', 'instagram', 'youtube', 'tiktok', 'linkedin', 'snapchat'];
const VALID_STYLE_REQUIRED_KEYS = [
  'fontFamily',
  'fontSize',
  'placement',
  'verticalOffset',
  'alignment',
  'preset',
  'textColor',
  'accentColor',
];
const VALID_STYLE_ALLOWED_KEYS = [
  'fontFamily',
  'fontSize',
  'placement',
  'verticalOffset',
  'horizontalOffset',
  'maxWidthPct',
  'alignment',
  'preset',
  'textColor',
  'accentColor',
  'animation',
  'aspectRatio',
  'fitMode',
  'focalX',
  'focalY',
  'videoScale',
  'brandWatermark',
  'audioPreset',
  'gradientEnabled',
  'gradientColor',
  'gradientPosition',
  'gradientStyle',
  'gradientHeight',
  'gradientWidth',
  'gradientOpacity',
];
const VALID_STYLE_PLACEMENTS = ['top', 'center', 'bottom'];
const VALID_STYLE_ALIGNMENTS = ['left', 'center', 'right'];
const VALID_STYLE_PRESETS = [
  'clean_box',
  'box_highlight',
  'bold_outline',
  'outline_highlight',
  'highlight_active',
  'minimal_shadow',
  'neon_glow',
  'frosted_glass',
  'accent_box',
  'cinema_strip',
];
const VALID_STYLE_ANIMATIONS = [
  'none',
  'pop',
  'slide_up',
  'slide_left',
  'bounce',
  'zoom_out',
  'blur_in',
  'flip',
  'glow',
  'shake',
  'wave',
  'typewriter',
  'karaoke',
  'fade',
];
const VALID_STYLE_RATIOS = ['9:16', '16:9', '1:1', '4:5'];
const VALID_STYLE_FIT_MODES = ['cover', 'contain_blur'];
const VALID_STYLE_AUDIO_PRESETS = ['off', 'studio_voice', 'podcast_warm', 'crisp_broadcast', 'noisy_room'];
const VALID_GRADIENT_POSITIONS = ['top', 'bottom', 'left', 'right'];
const VALID_GRADIENT_STYLES = ['linear', 'soft', 'intense', 'radial', 'bar'];
const REEL_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const REEL_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const REEL_TIME_RE = /^[0-9]{2}:[0-9]{2}$/;
const CONTENT_REPAIR_KEYS = new Set([
  'title',
  'hook',
  'description',
  'startSec',
  'endSec',
  'durationSec',
  'thumbnailUrl',
  'captionStyle',
  'captions',
]);
const STATUS_REPAIR_KEYS = new Set([
  'status',
  'scheduledDate',
  'scheduledTime',
  'platforms',
  'approvalGranted',
  'status+approvalGranted',
  'reviewNote',
  'metrics',
]);

function isFirestoreTimestampLike(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  );
}

function isInNumberRange(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function diagnoseCaptionStyleIssues(style: unknown, prefix = 'captionStyle'): string[] {
  if (typeof style !== 'object' || style === null || Array.isArray(style)) {
    return [prefix];
  }
  const s = style as Record<string, unknown>;
  const issues: string[] = [];
  const keys = Object.keys(s);
  const missing = VALID_STYLE_REQUIRED_KEYS.filter((k) => !(k in s));
  if (missing.length > 0) issues.push(`${prefix}.missing(${missing.join(',')})`);
  const extra = keys.filter((k) => !VALID_STYLE_ALLOWED_KEYS.includes(k));
  if (extra.length > 0) issues.push(`${prefix}.extra(${extra.join(',')})`);
  if (typeof s.fontFamily !== 'string' || utf8ByteLength(s.fontFamily) < 1 || utf8ByteLength(s.fontFamily) > 60) {
    issues.push(`${prefix}.fontFamily`);
  }
  if (!isInNumberRange(s.fontSize, 14, 56)) issues.push(`${prefix}.fontSize`);
  if (typeof s.placement !== 'string' || !VALID_STYLE_PLACEMENTS.includes(s.placement)) {
    issues.push(`${prefix}.placement`);
  }
  if (!isInNumberRange(s.verticalOffset, 5, 95)) issues.push(`${prefix}.verticalOffset`);
  if ('horizontalOffset' in s && !isInNumberRange(s.horizontalOffset, 5, 95)) {
    issues.push(`${prefix}.horizontalOffset`);
  }
  if ('maxWidthPct' in s && !isInNumberRange(s.maxWidthPct, 20, 100)) {
    issues.push(`${prefix}.maxWidthPct`);
  }
  if (typeof s.alignment !== 'string' || !VALID_STYLE_ALIGNMENTS.includes(s.alignment)) {
    issues.push(`${prefix}.alignment`);
  }
  if (typeof s.preset !== 'string' || !VALID_STYLE_PRESETS.includes(s.preset)) {
    issues.push(`${prefix}.preset`);
  }
  if (typeof s.textColor !== 'string' || !HEX_REGEX.test(s.textColor)) {
    issues.push(`${prefix}.textColor`);
  }
  if (typeof s.accentColor !== 'string' || !HEX_REGEX.test(s.accentColor)) {
    issues.push(`${prefix}.accentColor`);
  }
  if ('animation' in s && (typeof s.animation !== 'string' || !VALID_STYLE_ANIMATIONS.includes(s.animation))) {
    issues.push(`${prefix}.animation`);
  }
  if ('aspectRatio' in s && (typeof s.aspectRatio !== 'string' || !VALID_STYLE_RATIOS.includes(s.aspectRatio))) {
    issues.push(`${prefix}.aspectRatio`);
  }
  if ('fitMode' in s && (typeof s.fitMode !== 'string' || !VALID_STYLE_FIT_MODES.includes(s.fitMode))) {
    issues.push(`${prefix}.fitMode`);
  }
  if ('focalX' in s && !isInNumberRange(s.focalX, 0, 100)) issues.push(`${prefix}.focalX`);
  if ('focalY' in s && !isInNumberRange(s.focalY, 0, 100)) issues.push(`${prefix}.focalY`);
  if ('videoScale' in s && !isInNumberRange(s.videoScale, 50, 300)) issues.push(`${prefix}.videoScale`);
  if ('brandWatermark' in s && (typeof s.brandWatermark !== 'string' || utf8ByteLength(s.brandWatermark) > 60)) {
    issues.push(`${prefix}.brandWatermark`);
  }
  if ('audioPreset' in s && (typeof s.audioPreset !== 'string' || !VALID_STYLE_AUDIO_PRESETS.includes(s.audioPreset))) {
    issues.push(`${prefix}.audioPreset`);
  }
  if ('gradientEnabled' in s && typeof s.gradientEnabled !== 'boolean') {
    issues.push(`${prefix}.gradientEnabled`);
  }
  if ('gradientColor' in s && (typeof s.gradientColor !== 'string' || !HEX_REGEX.test(s.gradientColor))) {
    issues.push(`${prefix}.gradientColor`);
  }
  if (
    'gradientPosition' in s &&
    (typeof s.gradientPosition !== 'string' || !VALID_GRADIENT_POSITIONS.includes(s.gradientPosition))
  ) {
    issues.push(`${prefix}.gradientPosition`);
  }
  if (
    'gradientStyle' in s &&
    (typeof s.gradientStyle !== 'string' || !VALID_GRADIENT_STYLES.includes(s.gradientStyle))
  ) {
    issues.push(`${prefix}.gradientStyle`);
  }
  if ('gradientHeight' in s && !isInNumberRange(s.gradientHeight, 10, 100)) {
    issues.push(`${prefix}.gradientHeight`);
  }
  if ('gradientWidth' in s && !isInNumberRange(s.gradientWidth, 10, 100)) {
    issues.push(`${prefix}.gradientWidth`);
  }
  if ('gradientOpacity' in s && !isInNumberRange(s.gradientOpacity, 0, 100)) {
    issues.push(`${prefix}.gradientOpacity`);
  }
  return issues;
}

function diagnoseCaptionsIssues(captions: unknown, prefix = 'captions'): string[] {
  if (!Array.isArray(captions) || captions.length > 40) return [prefix];
  if (captions.length === 0) return [];
  const first = captions[0];
  if (typeof first !== 'object' || first === null || Array.isArray(first)) return [`${prefix}[0]`];
  const text = (first as Record<string, unknown>).text;
  if (typeof text !== 'string' || utf8ByteLength(text) > 240) return [`${prefix}[0].text`];
  return [];
}

function diagnoseReelDocIssues(data: Record<string, unknown>, uid: string): string[] {
  const issues: string[] = [];
  if (data.ownerId !== uid) issues.push('ownerId');
  if (typeof data.projectId !== 'string' || !REEL_ID_RE.test(data.projectId)) issues.push('projectId');
  if (typeof data.title !== 'string' || utf8ByteLength(data.title) < 1 || utf8ByteLength(data.title) > 140) {
    issues.push('title');
  }
  if (typeof data.hook !== 'string' || utf8ByteLength(data.hook) > 240) issues.push('hook');
  if (typeof data.description !== 'string' || utf8ByteLength(data.description) > 1200) issues.push('description');
  if (!isInNumberRange(data.startSec, 0, 86400)) issues.push('startSec');
  if (!isInNumberRange(data.endSec, 0, 86400) || typeof data.startSec !== 'number' || (data.endSec as number) <= data.startSec) {
    issues.push('endSec');
  }
  if (!isInNumberRange(data.durationSec, 0.001, 600)) issues.push('durationSec');
  if (typeof data.thumbnailUrl !== 'string' || utf8ByteLength(data.thumbnailUrl) > 500) issues.push('thumbnailUrl');
  if (typeof data.status !== 'string' || !VALID_REEL_STATUSES.includes(data.status)) issues.push('status');
  if (typeof data.scheduledDate !== 'string' || !REEL_DATE_RE.test(data.scheduledDate)) issues.push('scheduledDate');
  if (typeof data.scheduledTime !== 'string' || !REEL_TIME_RE.test(data.scheduledTime)) issues.push('scheduledTime');
  if (
    !Array.isArray(data.platforms) ||
    data.platforms.length > 7 ||
    data.platforms.some((p) => typeof p !== 'string' || !VALID_PLATFORMS_LIST.includes(p))
  ) {
    issues.push('platforms');
  }
  if (typeof data.approvalGranted !== 'boolean') {
    issues.push('approvalGranted');
  } else if ((data.status === 'approved' || data.status === 'published') && data.approvalGranted !== true) {
    issues.push('status+approvalGranted');
  }
  if (typeof data.reviewNote !== 'string' || utf8ByteLength(data.reviewNote) > 400) issues.push('reviewNote');
  issues.push(...diagnoseCaptionStyleIssues(data.captionStyle));
  issues.push(...diagnoseCaptionsIssues(data.captions));
  if (
    !isInNumberRange(data.views, 0, Number.MAX_SAFE_INTEGER) ||
    !isInNumberRange(data.likes, 0, Number.MAX_SAFE_INTEGER) ||
    !isInNumberRange(data.comments, 0, Number.MAX_SAFE_INTEGER) ||
    !isInNumberRange(data.shares, 0, Number.MAX_SAFE_INTEGER) ||
    !isInNumberRange(data.watchRate, 0, 100)
  ) {
    issues.push('metrics');
  }
  if (!isFirestoreTimestampLike(data.createdAt)) issues.push('createdAt');
  if (!isFirestoreTimestampLike(data.updatedAt)) issues.push('updatedAt');
  return issues;
}

function diagnoseReelPatchIssues(patch: Record<string, unknown>): string[] {
  const issues: string[] = [];
  if ('title' in patch && (typeof patch.title !== 'string' || utf8ByteLength(patch.title) < 1 || utf8ByteLength(patch.title) > 140)) {
    issues.push('patch.title');
  }
  if ('hook' in patch && (typeof patch.hook !== 'string' || utf8ByteLength(patch.hook) > 240)) {
    issues.push('patch.hook');
  }
  if ('description' in patch && (typeof patch.description !== 'string' || utf8ByteLength(patch.description) > 1200)) {
    issues.push('patch.description');
  }
  if ('thumbnailUrl' in patch && (typeof patch.thumbnailUrl !== 'string' || utf8ByteLength(patch.thumbnailUrl) > 500)) {
    issues.push('patch.thumbnailUrl');
  }
  if ('reviewNote' in patch && (typeof patch.reviewNote !== 'string' || utf8ByteLength(patch.reviewNote) > 400)) {
    issues.push('patch.reviewNote');
  }
  if ('startSec' in patch && !isInNumberRange(patch.startSec, 0, 86400)) issues.push('patch.startSec');
  if ('endSec' in patch && !isInNumberRange(patch.endSec, 0, 86400)) issues.push('patch.endSec');
  if ('durationSec' in patch && !isInNumberRange(patch.durationSec, 0.001, 600)) issues.push('patch.durationSec');
  if ('scheduledDate' in patch && (typeof patch.scheduledDate !== 'string' || !REEL_DATE_RE.test(patch.scheduledDate))) {
    issues.push('patch.scheduledDate');
  }
  if ('scheduledTime' in patch && (typeof patch.scheduledTime !== 'string' || !REEL_TIME_RE.test(patch.scheduledTime))) {
    issues.push('patch.scheduledTime');
  }
  if ('platforms' in patch) {
    if (
      !Array.isArray(patch.platforms) ||
      patch.platforms.length > 7 ||
      patch.platforms.some((p) => typeof p !== 'string' || !VALID_PLATFORMS_LIST.includes(p))
    ) {
      issues.push('patch.platforms');
    }
  }
  if ('captionStyle' in patch) {
    issues.push(...diagnoseCaptionStyleIssues(patch.captionStyle, 'patch.captionStyle'));
  }
  if ('captions' in patch) {
    issues.push(...diagnoseCaptionsIssues(patch.captions, 'patch.captions'));
  }
  return issues;
}

function getIssueRootKey(issue: string): string {
  return issue.split('.')[0].split('[')[0];
}

function buildLegacyReelRepairPatches(
  existingData: Record<string, unknown>,
  issues: string[],
  fallbackReel?: ReelRecord
): Array<Record<string, unknown>> {
  const roots = new Set(issues.map(getIssueRootKey));
  // Never attempt automatic repair for identity or immutable timestamp fields
  if (roots.has('ownerId') || roots.has('projectId') || roots.has('createdAt')) {
    return [];
  }

  const patches: Array<Record<string, unknown>> = [];
  const needsContentRepair = Array.from(roots).some((k) => CONTENT_REPAIR_KEYS.has(k));
  const needsStatusRepair = Array.from(roots).some((k) => STATUS_REPAIR_KEYS.has(k));

  if (needsContentRepair) {
    const durationSec = Math.max(
      5,
      Math.min(600, Math.round(toFiniteNumber(existingData.durationSec ?? fallbackReel?.durationSec, 30)))
    );
    const startSec = Math.max(
      0,
      Math.min(86399, Math.round(toFiniteNumber(existingData.startSec ?? fallbackReel?.startSec, 0)))
    );
    const endSec = Math.max(
      startSec + 1,
      Math.min(86400, Math.round(toFiniteNumber(existingData.endSec ?? fallbackReel?.endSec, startSec + durationSec)))
    );
    const rawStyle =
      typeof existingData.captionStyle === 'object' && existingData.captionStyle !== null && !Array.isArray(existingData.captionStyle)
        ? (existingData.captionStyle as Partial<ReelRecord['captionStyle']>)
        : fallbackReel?.captionStyle || {};
    const rawCaps = Array.isArray(existingData.captions)
      ? existingData.captions
      : Array.isArray(fallbackReel?.captions)
        ? fallbackReel.captions
        : [];
    patches.push({
      title: sanitizeText(String(existingData.title ?? fallbackReel?.title ?? 'Untitled reel'), 140) || 'Untitled reel',
      hook: sanitizeText(String(existingData.hook ?? fallbackReel?.hook ?? ''), 240),
      description: sanitizeText(String(existingData.description ?? fallbackReel?.description ?? ''), 1200),
      startSec,
      endSec,
      durationSec,
      thumbnailUrl: sanitizeText(String(existingData.thumbnailUrl ?? fallbackReel?.thumbnailUrl ?? ''), 500),
      captionStyle: sanitizeCaptionStyle(rawStyle),
      captions: sanitizeCaptions(rawCaps as ReelRecord['captions'], durationSec),
      updatedAt: serverTimestamp(),
    });
  }

  if (needsStatusRepair) {
    const rawStatus = typeof existingData.status === 'string' && VALID_REEL_STATUSES.includes(existingData.status)
      ? existingData.status
      : 'draft';
    const approvalGranted = Boolean(existingData.approvalGranted);
    // Preserve terminal/approval invariants — never elevate approvalGranted
    const safeStatus = rawStatus === 'approved' && !approvalGranted ? 'pending_approval' : rawStatus;
    patches.push({
      status: safeStatus,
      approvalGranted,
      reviewNote: sanitizeText(String(existingData.reviewNote ?? fallbackReel?.reviewNote ?? ''), 400),
      platforms: sanitizePlatforms(existingData.platforms ?? fallbackReel?.platforms),
      scheduledDate: sanitizeDate(String(existingData.scheduledDate ?? fallbackReel?.scheduledDate ?? '')),
      scheduledTime: sanitizeTime(String(existingData.scheduledTime ?? fallbackReel?.scheduledTime ?? '12:00')),
      views: Math.max(0, Math.round(toFiniteNumber(existingData.views, 0))),
      likes: Math.max(0, Math.round(toFiniteNumber(existingData.likes, 0))),
      comments: Math.max(0, Math.round(toFiniteNumber(existingData.comments, 0))),
      shares: Math.max(0, Math.round(toFiniteNumber(existingData.shares, 0))),
      watchRate: Math.max(0, Math.min(100, Math.round(toFiniteNumber(existingData.watchRate, 0)))),
      updatedAt: serverTimestamp(),
    });
  }

  return patches;
}

function summarizeCaptionStyleMeta(style: unknown): Record<string, unknown> {
  if (typeof style !== 'object' || style === null || Array.isArray(style)) {
    return { type: style === null ? 'null' : Array.isArray(style) ? 'array' : typeof style };
  }
  const s = style as Record<string, unknown>;
  const keys = Object.keys(s).sort();
  return {
    keyCount: keys.length,
    keys,
    fontFamilyBytes: typeof s.fontFamily === 'string' ? utf8ByteLength(s.fontFamily) : typeof s.fontFamily,
    fontSize: s.fontSize,
    fontSizeType: typeof s.fontSize,
    placement: s.placement,
    verticalOffset: s.verticalOffset,
    horizontalOffset: 'horizontalOffset' in s ? s.horizontalOffset : 'absent',
    maxWidthPct: 'maxWidthPct' in s ? s.maxWidthPct : 'absent',
    alignment: s.alignment,
    preset: s.preset,
    textColor: typeof s.textColor === 'string' ? s.textColor : typeof s.textColor,
    accentColor: typeof s.accentColor === 'string' ? s.accentColor : typeof s.accentColor,
    animation: 'animation' in s ? s.animation : 'absent',
    aspectRatio: 'aspectRatio' in s ? s.aspectRatio : 'absent',
    fitMode: 'fitMode' in s ? s.fitMode : 'absent',
    focalX: 'focalX' in s ? s.focalX : 'absent',
    focalY: 'focalY' in s ? s.focalY : 'absent',
    videoScale: 'videoScale' in s ? s.videoScale : 'absent',
    watermarkBytes:
      'brandWatermark' in s
        ? typeof s.brandWatermark === 'string'
          ? utf8ByteLength(s.brandWatermark)
          : typeof s.brandWatermark
        : 'absent',
    audioPreset: 'audioPreset' in s ? s.audioPreset : 'absent',
    gradientEnabled: 'gradientEnabled' in s ? s.gradientEnabled : 'absent',
    gradientColor: 'gradientColor' in s ? s.gradientColor : 'absent',
    gradientPosition: 'gradientPosition' in s ? s.gradientPosition : 'absent',
    gradientStyle: 'gradientStyle' in s ? s.gradientStyle : 'absent',
    gradientHeight: 'gradientHeight' in s ? s.gradientHeight : 'absent',
    gradientWidth: 'gradientWidth' in s ? s.gradientWidth : 'absent',
    gradientOpacity: 'gradientOpacity' in s ? s.gradientOpacity : 'absent',
  };
}

function summarizeCaptionsMeta(captions: unknown): Record<string, unknown> {
  if (!Array.isArray(captions)) return { isArray: false, type: typeof captions };
  const first = captions[0];
  const firstObj =
    typeof first === 'object' && first !== null && !Array.isArray(first)
      ? (first as Record<string, unknown>)
      : null;
  const firstText = firstObj ? firstObj.text : undefined;
  return {
    count: captions.length,
    firstType: first === undefined ? 'none' : first === null ? 'null' : Array.isArray(first) ? 'array' : typeof first,
    firstTextType: typeof firstText,
    firstTextBytes: typeof firstText === 'string' ? utf8ByteLength(firstText) : null,
    hasNonMapEntry: captions.some((item) => typeof item !== 'object' || item === null || Array.isArray(item)),
  };
}

function summarizeTimestampKind(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value !== 'object') return typeof value;
  const obj = value as { toDate?: unknown; seconds?: unknown; nanoseconds?: unknown };
  const hasToDate = typeof obj.toDate === 'function';
  const hasSeconds = typeof obj.seconds === 'number';
  const hasNanos = typeof obj.nanoseconds === 'number';
  return `obj(toDate:${hasToDate},s:${hasSeconds},ns:${hasNanos})`;
}

async function updateReelWithFallback(
  uid: string,
  reelId: string,
  patch: Record<string, unknown>,
  fallbackReel?: ReelRecord
): Promise<void> {
  const path = `users/${uid}/reels/${reelId}`;
  const ref = doc(db, 'users', uid, 'reels', reelId);
  await waitForPendingReelCreate(uid, reelId);
  try {
    await updateDoc(ref, patch);
  } catch (error) {
    const code = getFirestoreErrorCode(error);
    const details: Record<string, unknown> = {
      code: code || 'unknown',
      patchKeys: Object.keys(patch),
      patchIssues: diagnoseReelPatchIssues(patch),
      patchEndGtStart:
        typeof patch.startSec === 'number' && typeof patch.endSec === 'number'
          ? patch.endSec > patch.startSec
          : 'n/a',
    };
    if (code === 'permission-denied' && auth.currentUser) {
      try {
        const beforeToken = await auth.currentUser.getIdTokenResult(false);
        details.tokenEmailVerifiedBefore = beforeToken.claims.email_verified === true;
        details.tokenSignInProvider = beforeToken.signInProvider || 'unknown';
        const issuedMs = Date.parse(beforeToken.issuedAtTime || '');
        if (Number.isFinite(issuedMs)) {
          details.tokenAgeSec = Math.round((Date.now() - issuedMs) / 1000);
        }
        // Force-refresh token once in case email_verified or auth claims are stale
        const freshToken = await auth.currentUser.getIdTokenResult(true);
        details.tokenEmailVerifiedAfter = freshToken.claims.email_verified === true;
        details.tokenRefreshed = true;
        try {
          await updateDoc(ref, patch);
          return;
        } catch (retryError) {
          details.retryAfterRefreshCode = getFirestoreErrorCode(retryError) || 'unknown';
        }
      } catch {
        details.tokenCheckFailed = true;
      }
    }
    if (code === 'not-found' || code === 'permission-denied') {
      const serverSnap = await getDocFromServer(ref).catch(() => null);
      const snap = serverSnap ?? (await getDoc(ref).catch(() => null));
      details.readSource = serverSnap ? 'server' : snap ? 'cache_or_default' : 'failed';
      details.hasExistingSnap = Boolean(snap);
      details.snapExists = Boolean(snap?.exists());
      if (snap) {
        details.fromCache = snap.metadata.fromCache;
        details.hasPendingWrites = snap.metadata.hasPendingWrites;
      }
      if (snap && !snap.exists() && fallbackReel) {
        try {
          await setDoc(ref, buildReelCreatePayload(uid, fallbackReel));
          return;
        } catch (createError) {
          handleFirestoreError(createError, OperationType.CREATE, path, details);
        }
      }
      if (snap && snap.exists()) {
        const existingData = snap.data() as Record<string, unknown>;
        details.existingStatus = typeof existingData.status === 'string' ? existingData.status : 'missing';
        details.existingMatchesOwner = existingData.ownerId === uid;
        if (existingData.status === 'published') {
          return;
        }
        if (code === 'permission-denied') {
          const issues = diagnoseReelDocIssues(existingData, uid);
          details.existingDocIssues = issues;
          details.existingKeys = Object.keys(existingData);
          details.ruleChecks = {
            validUserId: REEL_ID_RE.test(uid),
            validReelId: REEL_ID_RE.test(reelId),
            validProjectId: typeof existingData.projectId === 'string' && REEL_ID_RE.test(existingData.projectId),
            projectIdLen: typeof existingData.projectId === 'string' ? existingData.projectId.length : null,
            existingCreatedAt: summarizeTimestampKind(existingData.createdAt),
            existingUpdatedAt: summarizeTimestampKind(existingData.updatedAt),
            existingNumbers: [existingData.startSec, existingData.endSec, existingData.durationSec],
            patchNumbers: [patch.startSec ?? null, patch.endSec ?? null, patch.durationSec ?? null],
            existingThumbBytes:
              typeof existingData.thumbnailUrl === 'string' ? utf8ByteLength(existingData.thumbnailUrl) : typeof existingData.thumbnailUrl,
            patchTextBytes: {
              title: typeof patch.title === 'string' ? utf8ByteLength(patch.title) : null,
              hook: typeof patch.hook === 'string' ? utf8ByteLength(patch.hook) : null,
              description: typeof patch.description === 'string' ? utf8ByteLength(patch.description) : null,
            },
            existingTextBytes: {
              title: typeof existingData.title === 'string' ? utf8ByteLength(existingData.title) : null,
              hook: typeof existingData.hook === 'string' ? utf8ByteLength(existingData.hook) : null,
              description: typeof existingData.description === 'string' ? utf8ByteLength(existingData.description) : null,
              reviewNote: typeof existingData.reviewNote === 'string' ? utf8ByteLength(existingData.reviewNote) : null,
            },
            existingPlatforms: existingData.platforms,
            patchStyle: 'captionStyle' in patch ? summarizeCaptionStyleMeta(patch.captionStyle) : 'absent',
            existingStyle: summarizeCaptionStyleMeta(existingData.captionStyle),
            patchCaptions: 'captions' in patch ? summarizeCaptionsMeta(patch.captions) : 'absent',
            existingCaptions: summarizeCaptionsMeta(existingData.captions),
          };
          if (issues.length > 0 && existingData.ownerId === uid) {
            const repairPatches = buildLegacyReelRepairPatches(existingData, issues, fallbackReel);
            if (repairPatches.length > 0) {
              details.repairAttempted = true;
              try {
                for (const repairPatch of repairPatches) {
                  await updateDoc(ref, repairPatch);
                }
                await updateDoc(ref, patch);
                return;
              } catch (repairError) {
                details.repairError = getFirestoreErrorCode(repairError) || 'unknown';
              }
            }
          }
        }
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path, details);
  }
}

export async function seedSampleWorkspaceInFirestore(uid: string): Promise<{
  projects: LongVideoProject[];
  reels: ReelRecord[];
  platforms: PlatformConnection[];
}> {
  const sampleProjects = createSampleProjects(uid);
  const sampleReels = createSampleReels(uid).slice(0, 2); // 1 project + 2 reels + 7 platforms = 10 docs total
  const defaultPlatforms = createDefaultPlatforms(uid);

  const batch = writeBatch(db);
  for (const proj of sampleProjects) {
    batch.set(doc(db, 'users', uid, 'projects', sanitizeId(proj.id)), {
      ownerId: uid,
      title: sanitizeText(proj.title, 160),
      sourceType:
        proj.sourceType === 'upload' || proj.sourceType === 'sample' ? proj.sourceType : 'transcript',
      durationSec: Math.max(0, Math.min(86400, toFiniteNumber(proj.durationSec, 0))),
      transcript: sanitizeText(proj.transcript, 15000),
      thumbnailUrl: sanitizeText(proj.thumbnailUrl, 500),
      reelCount: sampleReels.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const reel of sampleReels) {
    batch.set(
      doc(db, 'users', uid, 'reels', sanitizeId(reel.id)),
      buildReelCreatePayload(uid, reel)
    );
  }

  for (const conn of defaultPlatforms) {
    batch.set(doc(db, 'users', uid, 'platforms', sanitizeId(conn.id)), {
      ownerId: uid,
      platform: conn.platform,
      handle: sanitizeText(conn.handle, 80) || '@creator',
      connected: Boolean(conn.connected),
      requireApproval: Boolean(conn.requireApproval),
      defaultHashtags: sanitizeText(conn.defaultHashtags, 280),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/seed`);
  }

  return { projects: sampleProjects, reels: sampleReels, platforms: defaultPlatforms };
}

export async function saveGeneratedBatch(
  uid: string,
  project: LongVideoProject,
  newReels: ReelRecord[]
): Promise<void> {
  const batch = writeBatch(db);
  const projectId = sanitizeId(project.id, 'proj');
  const safeSourceType =
    project.sourceType === 'upload' || project.sourceType === 'sample'
      ? project.sourceType
      : 'transcript';

  batch.set(doc(db, 'users', uid, 'projects', projectId), {
    ownerId: uid,
    title: sanitizeText(project.title, 160) || 'Untitled video',
    sourceType: safeSourceType,
    durationSec: Math.max(0, Math.min(86400, toFiniteNumber(project.durationSec, 0))),
    transcript: sanitizeText(project.transcript, 15000),
    thumbnailUrl: sanitizeText(project.thumbnailUrl, 500),
    reelCount: Math.max(0, Math.min(100, newReels.length)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const reelKeys: string[] = [];
  for (const reel of newReels) {
    const reelId = sanitizeId(reel.id, 'reel');
    reelKeys.push(`${uid}/${reelId}`);
    batch.set(
      doc(db, 'users', uid, 'reels', reelId),
      buildReelCreatePayload(uid, { ...reel, projectId })
    );
  }

  const commitPromise = batch.commit();
  for (const key of reelKeys) {
    pendingReelCreates.set(key, commitPromise);
  }

  try {
    await commitPromise;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/projects/${projectId}`);
  } finally {
    for (const key of reelKeys) {
      if (pendingReelCreates.get(key) === commitPromise) {
        pendingReelCreates.delete(key);
      }
    }
  }
}

export async function persistReelContent(uid: string, reel: ReelRecord): Promise<void> {
  const reelId = sanitizeId(reel.id, 'reel');
  const durationSec = Math.max(5, Math.min(600, Math.round(toFiniteNumber(reel.durationSec, 30))));
  const startSec = Math.max(0, Math.min(86399, Math.round(toFiniteNumber(reel.startSec, 0))));
  const endSec = Math.max(
    startSec + 1,
    Math.min(86400, Math.round(toFiniteNumber(reel.endSec, startSec + durationSec)))
  );
  await updateReelWithFallback(
    uid,
    reelId,
    {
      title: sanitizeText(reel.title, 140) || 'Untitled reel',
      hook: sanitizeText(reel.hook, 240),
      description: sanitizeText(reel.description, 1200),
      startSec,
      endSec,
      durationSec,
      captionStyle: sanitizeCaptionStyle(reel.captionStyle),
      captions: sanitizeCaptions(Array.isArray(reel.captions) ? reel.captions : [], durationSec),
      updatedAt: serverTimestamp(),
    },
    reel
  );
}

export async function persistReelSchedule(
  uid: string,
  reelIdRaw: string,
  scheduledDate: string,
  scheduledTime: string,
  platforms: ReelRecord['platforms'],
  fallbackReel?: ReelRecord
): Promise<void> {
  const reelId = sanitizeId(reelIdRaw, 'reel');
  const safeDate = sanitizeDate(scheduledDate);
  const safeTime = sanitizeTime(scheduledTime);
  const safePlatforms = sanitizePlatforms(platforms);
  await updateReelWithFallback(
    uid,
    reelId,
    {
      scheduledDate: safeDate,
      scheduledTime: safeTime,
      platforms: safePlatforms,
      updatedAt: serverTimestamp(),
    },
    fallbackReel
      ? {
          ...fallbackReel,
          scheduledDate: safeDate,
          scheduledTime: safeTime,
          platforms: safePlatforms,
        }
      : undefined
  );
}

export async function persistReelStatusAction(
  uid: string,
  reel: ReelRecord
): Promise<void> {
  const reelId = sanitizeId(reel.id, 'reel');
  await updateReelWithFallback(
    uid,
    reelId,
    {
      status: reel.status,
      approvalGranted: Boolean(reel.approvalGranted),
      reviewNote: sanitizeText(reel.reviewNote, 400),
      platforms: sanitizePlatforms(reel.platforms),
      scheduledDate: sanitizeDate(reel.scheduledDate),
      scheduledTime: sanitizeTime(reel.scheduledTime),
      views: Math.max(0, Math.round(toFiniteNumber(reel.views, 0))),
      likes: Math.max(0, Math.round(toFiniteNumber(reel.likes, 0))),
      comments: Math.max(0, Math.round(toFiniteNumber(reel.comments, 0))),
      shares: Math.max(0, Math.round(toFiniteNumber(reel.shares, 0))),
      watchRate: Math.max(0, Math.min(100, Math.round(toFiniteNumber(reel.watchRate, 0)))),
      updatedAt: serverTimestamp(),
    },
    reel
  );
}

export async function removeReel(uid: string, reelIdRaw: string): Promise<void> {
  const reelId = sanitizeId(reelIdRaw, 'reel');
  const path = `users/${uid}/reels/${reelId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'reels', reelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function removeReelsBatch(uid: string, reelIds: string[]): Promise<void> {
  if (reelIds.length === 0) return;
  const path = `users/${uid}/reels`;
  try {
    const batch = writeBatch(db);
    for (const rawId of reelIds.slice(0, 400)) {
      const reelId = sanitizeId(rawId, 'reel');
      batch.delete(doc(db, 'users', uid, 'reels', reelId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function persistPlatformConnection(
  uid: string,
  conn: PlatformConnection
): Promise<void> {
  const platformId = sanitizeId(conn.platform, 'platform');
  const path = `users/${uid}/platforms/${platformId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'platforms', platformId), {
      ownerId: uid,
      platform: conn.platform,
      handle: sanitizeText(conn.handle, 80) || '@creator',
      connected: Boolean(conn.connected),
      requireApproval: Boolean(conn.requireApproval),
      defaultHashtags: sanitizeText(conn.defaultHashtags, 280),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetAllPlatformsInFirestore(
  uid: string,
  defaults: PlatformConnection[]
): Promise<void> {
  const batch = writeBatch(db);
  for (const conn of defaults) {
    const platformId = sanitizeId(conn.platform, 'platform');
    batch.set(doc(db, 'users', uid, 'platforms', platformId), {
      ownerId: uid,
      platform: conn.platform,
      handle: sanitizeText(conn.handle, 80) || '@creator',
      connected: false,
      requireApproval: true,
      defaultHashtags: sanitizeText(conn.defaultHashtags, 280),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/platforms`);
  }
}

export async function loadBrandTemplates(uid: string): Promise<BrandTemplate[]> {
  const path = `users/${uid}/brandTemplates`;
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(25))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        name: String(data.name || 'Custom template'),
        handle: String(data.handle || ''),
        captionStyle: sanitizeCaptionStyle(data.captionStyle || {}),
        createdAt: toIsoOrNull(data.createdAt),
        updatedAt: toIsoOrNull(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveBrandTemplate(uid: string, template: BrandTemplate): Promise<void> {
  const templateId = sanitizeId(template.id, 'tpl');
  const path = `users/${uid}/brandTemplates/${templateId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'brandTemplates', templateId), {
      ownerId: uid,
      name: sanitizeText(template.name, 80) || 'Brand template',
      handle: sanitizeText(template.handle, 60),
      captionStyle: sanitizeCaptionStyle(template.captionStyle),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeBrandTemplate(uid: string, templateIdRaw: string): Promise<void> {
  const templateId = sanitizeId(templateIdRaw, 'tpl');
  const path = `users/${uid}/brandTemplates/${templateId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'brandTemplates', templateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
