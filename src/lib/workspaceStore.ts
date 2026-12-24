import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  sanitizeCaptionStyle,
  sanitizeCaptions,
  sanitizeDate,
  sanitizeId,
  sanitizePlatforms,
  sanitizeText,
  sanitizeTime,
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

function buildReelCreatePayload(uid: string, reel: ReelRecord) {
  const startSec = Math.max(0, Math.min(86399, Math.round(reel.startSec)));
  const durationSec = Math.max(5, Math.min(600, Math.round(reel.durationSec)));
  const endSec = Math.max(startSec + 1, Math.min(86400, Math.round(reel.endSec)));
  const safeStatus =
    reel.status === 'approved' || reel.status === 'published'
      ? reel.approvalGranted
        ? reel.status
        : 'pending_approval'
      : reel.status;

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
    captions: sanitizeCaptions(reel.captions, durationSec),
    views: Math.max(0, Math.round(reel.views || 0)),
    likes: Math.max(0, Math.round(reel.likes || 0)),
    comments: Math.max(0, Math.round(reel.comments || 0)),
    shares: Math.max(0, Math.round(reel.shares || 0)),
    watchRate: Math.max(0, Math.min(100, Math.round(reel.watchRate || 0))),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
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
      sourceType: proj.sourceType,
      durationSec: Math.max(0, Math.min(86400, proj.durationSec)),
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
  batch.set(doc(db, 'users', uid, 'projects', projectId), {
    ownerId: uid,
    title: sanitizeText(project.title, 160) || 'Untitled video',
    sourceType: project.sourceType,
    durationSec: Math.max(0, Math.min(86400, project.durationSec)),
    transcript: sanitizeText(project.transcript, 15000),
    thumbnailUrl: sanitizeText(project.thumbnailUrl, 500),
    reelCount: Math.min(100, newReels.length),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const reel of newReels) {
    batch.set(
      doc(db, 'users', uid, 'reels', sanitizeId(reel.id, 'reel')),
      buildReelCreatePayload(uid, { ...reel, projectId })
    );
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/projects/${projectId}`);
  }
}

export async function persistReelContent(uid: string, reel: ReelRecord): Promise<void> {
  const reelId = sanitizeId(reel.id, 'reel');
  const path = `users/${uid}/reels/${reelId}`;
  const durationSec = Math.max(5, Math.min(600, Math.round(reel.durationSec)));
  const startSec = Math.max(0, Math.min(86399, Math.round(reel.startSec)));
  const endSec = Math.max(startSec + 1, Math.min(86400, Math.round(reel.endSec)));
  try {
    await updateDoc(doc(db, 'users', uid, 'reels', reelId), {
      title: sanitizeText(reel.title, 140) || 'Untitled reel',
      hook: sanitizeText(reel.hook, 240),
      description: sanitizeText(reel.description, 1200),
      startSec,
      endSec,
      durationSec,
      captionStyle: sanitizeCaptionStyle(reel.captionStyle),
      captions: sanitizeCaptions(reel.captions, durationSec),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistReelSchedule(
  uid: string,
  reelIdRaw: string,
  scheduledDate: string,
  scheduledTime: string,
  platforms: ReelRecord['platforms']
): Promise<void> {
  const reelId = sanitizeId(reelIdRaw, 'reel');
  const path = `users/${uid}/reels/${reelId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'reels', reelId), {
      scheduledDate: sanitizeDate(scheduledDate),
      scheduledTime: sanitizeTime(scheduledTime),
      platforms: sanitizePlatforms(platforms),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistReelStatusAction(
  uid: string,
  reel: ReelRecord
): Promise<void> {
  const reelId = sanitizeId(reel.id, 'reel');
  const path = `users/${uid}/reels/${reelId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'reels', reelId), {
      status: reel.status,
      approvalGranted: Boolean(reel.approvalGranted),
      reviewNote: sanitizeText(reel.reviewNote, 400),
      platforms: sanitizePlatforms(reel.platforms),
      scheduledDate: sanitizeDate(reel.scheduledDate),
      scheduledTime: sanitizeTime(reel.scheduledTime),
      views: Math.max(0, Math.round(reel.views || 0)),
      likes: Math.max(0, Math.round(reel.likes || 0)),
      comments: Math.max(0, Math.round(reel.comments || 0)),
      shares: Math.max(0, Math.round(reel.shares || 0)),
      watchRate: Math.max(0, Math.min(100, Math.round(reel.watchRate || 0))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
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
