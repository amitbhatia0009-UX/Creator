import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  Calendar,
  CheckSquare,
  Film,
  FolderDown,
  HelpCircle,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Share2,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './lib/firebase';
import {
  ensureUserProfile,
  loadBrandTemplates,
  loadUserWorkspace,
  persistPlatformConnection,
  persistReelContent,
  persistReelSchedule,
  persistReelStatusAction,
  removeBrandTemplate,
  removeReel,
  removeReelsBatch,
  resetAllPlatformsInFirestore,
  saveBrandTemplate,
  saveGeneratedBatch,
  seedSampleWorkspaceInFirestore,
} from './lib/workspaceStore';
import {
  createDefaultPlatforms,
  createSampleProjects,
  createSampleReels,
} from './data/seedData';
import type {
  AppView,
  BrandTemplate,
  LongVideoProject,
  PlatformConnection,
  ReelRecord,
  SocialPlatform,
} from './types';
import {
  captureVideoMetadataAndThumbnail,
  deleteDownloadedVideo,
  deleteSavedVideo,
  deleteVisualMediaBlob,
  getDownloadedVideoBlob,
  getSavedVideoBlob,
  isAudioFileOrMime,
  listDownloadedVideos,
  listSavedVideos,
  listSourceVideoBlobs,
  saveDownloadedVideo,
  saveSourceVideoBlob,
  saveVideoToLibrary,
  saveVisualMediaBlob,
  setSavedVideoKept,
  type DownloadedVideoRecord,
  type SavedVideoRecord,
} from './lib/savedVideosStore';
import {
  clearYouTubeAccessToken,
  connectYouTubeChannel,
  type YouTubeChannelInfo,
} from './lib/youtubeAuth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StudioView, type IncomingDownloadedSource } from './components/StudioView';
import { DownloadedVideosView } from './components/DownloadedVideosView';
import { SavedVideosView } from './components/SavedVideosView';
import { CalendarView } from './components/CalendarView';
import { ApprovalsView } from './components/ApprovalsView';
import { AnalyticsView } from './components/AnalyticsView';
import { ThumbnailStudioView } from './components/ThumbnailStudioView';
import { PlatformsView } from './components/PlatformsView';
import { DownloadTray } from './components/DownloadTray';
import { FeatureHelpBanner } from './components/FeatureHelpBanner';
import { HelpGuideModal } from './components/HelpGuideModal';
import type { FeatureGuideId } from './lib/featureGuides';

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'studio', label: 'Studio', Icon: Film },
  { id: 'downloads', label: 'Import & Downloaded video', Icon: FolderDown },
  { id: 'saved', label: 'Saved videos', Icon: Bookmark },
  { id: 'calendar', label: 'Calendar', Icon: Calendar },
  { id: 'approvals', label: 'Approvals', Icon: CheckSquare },
  { id: 'thumbnails', label: 'Thumbnails', Icon: ImageIcon },
  { id: 'analytics', label: 'Analytics', Icon: BarChart3 },
  { id: 'platforms', label: 'Platforms', Icon: Share2 },
];

const VIEW_TITLES: Record<AppView, string> = {
  studio: 'Studio',
  downloads: 'Import & Downloaded video',
  saved: 'Saved videos',
  calendar: 'Calendar',
  approvals: 'Approvals',
  thumbnails: 'Thumbnails',
  analytics: 'Analytics',
  platforms: 'Platforms',
};

function WorkspaceApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeView, setActiveView] = useState<AppView>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpGuideId, setHelpGuideId] = useState<FeatureGuideId>('view_studio');
  const [helpResetNonce, setHelpResetNonce] = useState(0);
  const openHelpFor = (id: FeatureGuideId) => {
    setHelpGuideId(id);
    setHelpOpen(true);
  };
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('cadence_lnb_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [activeMonthDate, setActiveMonthDate] = useState(() => new Date());
  const [focusApprovalId, setFocusApprovalId] = useState<string | null>(null);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('cadence_lnb_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const [projects, setProjects] = useState<LongVideoProject[]>(() => createSampleProjects('preview'));
  const [reels, setReels] = useState<ReelRecord[]>(() => createSampleReels('preview'));
  const [brandTemplates, setBrandTemplates] = useState<BrandTemplate[]>([]);
  const [platforms, setPlatforms] = useState<PlatformConnection[]>(() => createDefaultPlatforms('preview'));
  const [activeReelId, setActiveReelId] = useState<string>('reel_clarity_review');
  const [savedVideos, setSavedVideos] = useState<SavedVideoRecord[]>([]);
  const [loadingSavedVideos, setLoadingSavedVideos] = useState(false);
  const [downloadedVideos, setDownloadedVideos] = useState<DownloadedVideoRecord[]>([]);
  const [loadingDownloadedVideos, setLoadingDownloadedVideos] = useState(false);
  const [incomingDownloadedSource, setIncomingDownloadedSource] =
    useState<IncomingDownloadedSource | null>(null);
  const [youtubeChannel, setYoutubeChannel] = useState<YouTubeChannelInfo | null>(null);
  const [youtubeConnecting, setYoutubeConnecting] = useState(false);
  const [youtubeError, setYoutubeError] = useState('');

  const contentSaveTimers = useRef<Map<string, number>>(new Map());
  const handleClearIncomingSource = useCallback(() => setIncomingDownloadedSource(null), []);
  const currentOwnerId = user?.uid || 'preview';

  const activeMonthKey = useMemo(() => {
    const y = activeMonthDate.getFullYear();
    const m = String(activeMonthDate.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }, [activeMonthDate]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        clearYouTubeAccessToken();
        setYoutubeChannel(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      // Unauthenticated preview workspace (zero Firestore calls)
      setProjects(createSampleProjects('preview'));
      const sample = createSampleReels('preview');
      setReels(sample);
      setPlatforms(createDefaultPlatforms('preview'));
      setActiveReelId(sample[0]?.id || '');
      return;
    }

    let cancelled = false;
    setLoadingData(true);
    (async () => {
      try {
        await ensureUserProfile(user);
        const [loaded, loadedTemplates, sourceBlobs] = await Promise.all([
          loadUserWorkspace(user.uid),
          loadBrandTemplates(user.uid),
          listSourceVideoBlobs(user.uid).catch(
            () =>
              ({} as Record<
                string,
                { blob: Blob; fileName: string; mediaType?: 'image' | 'video' | 'audio' }
              >)
          ),
        ]);
        if (cancelled) return;
        const sourceUrls: Record<string, { url: string; isAudio: boolean }> = {};
        const bgMediaMap: Record<string, { url: string; type: 'image' | 'video'; name: string }> = {};
        for (const [key, entry] of Object.entries(sourceBlobs)) {
          const url = URL.createObjectURL(entry.blob);
          if (key.startsWith('bg_')) {
            const scopeId = key.slice(3);
            const mediaType: 'image' | 'video' =
              entry.mediaType === 'image' || entry.mediaType === 'video'
                ? entry.mediaType
                : entry.blob.type.startsWith('image/')
                  ? 'image'
                  : 'video';
            bgMediaMap[scopeId] = { url, type: mediaType, name: entry.fileName };
          } else {
            sourceUrls[key] = {
              url,
              isAudio:
                entry.mediaType === 'audio' ||
                isAudioFileOrMime(entry.fileName, entry.blob.type),
            };
          }
        }
        setProjects(
          loaded.projects.map((p) => {
            const src = sourceUrls[p.id];
            const bg = bgMediaMap[p.id];
            return {
              ...p,
              ...(src ? { localVideoUrl: src.url, sourceIsAudio: src.isAudio } : {}),
              ...(bg
                ? {
                    visualMediaUrl: bg.url,
                    visualMediaType: bg.type,
                    visualMediaName: bg.name,
                  }
                : {}),
            };
          })
        );
        setReels(
          loaded.reels.map((r) => {
            const src = sourceUrls[r.projectId];
            const bg = bgMediaMap[r.id] || bgMediaMap[r.projectId];
            return {
              ...r,
              ...(src ? { localVideoUrl: src.url, sourceIsAudio: src.isAudio } : {}),
              ...(bg
                ? {
                    visualMediaUrl: bg.url,
                    visualMediaType: bg.type,
                    visualMediaName: bg.name,
                  }
                : {}),
            };
          })
        );
        setBrandTemplates(loadedTemplates);
        const defaults = createDefaultPlatforms(user.uid);
        const byPlatform = new Map(loaded.platforms.map((p) => [p.platform, p]));
        setPlatforms(defaults.map((def) => byPlatform.get(def.platform) ?? def));
        setActiveReelId(loaded.reels[0]?.id || '');
      } catch (error) {
        if (!cancelled) {
          console.error('Failed loading workspace:', error);
          setAuthError('Could not load saved workspace data.');
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  useEffect(() => {
    let cancelled = false;
    setLoadingSavedVideos(true);
    setLoadingDownloadedVideos(true);
    void listSavedVideos(currentOwnerId)
      .then((rows) => {
        if (!cancelled) setSavedVideos(rows);
      })
      .catch((err) => {
        console.warn('Could not load saved videos:', err);
        if (!cancelled) setSavedVideos([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSavedVideos(false);
      });
    void listDownloadedVideos(currentOwnerId)
      .then((rows) => {
        if (!cancelled) setDownloadedVideos(rows);
      })
      .catch((err) => {
        console.warn('Could not load downloaded videos:', err);
        if (!cancelled) setDownloadedVideos([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingDownloadedVideos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentOwnerId]);

  useEffect(() => {
    const timers = contentSaveTimers.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign-in was cancelled.');
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    clearYouTubeAccessToken();
    setYoutubeChannel(null);
    setYoutubeError('');
    await signOut(auth);
  };

  const handleConnectYouTube = async () => {
    setYoutubeConnecting(true);
    setYoutubeError('');
    try {
      const { user: connectedUser, channel } = await connectYouTubeChannel();
      setYoutubeChannel(channel);
      const ytHandle = channel.customUrl || channel.title;
      setPlatforms((prev) =>
        prev.map((p) =>
          p.platform === 'youtube' ? { ...p, connected: true, handle: ytHandle } : p
        )
      );
      const existingYt = platforms.find((p) => p.platform === 'youtube');
      const nextYtConn: PlatformConnection = {
        id: existingYt?.id || 'youtube',
        ownerId: connectedUser.uid,
        platform: 'youtube',
        handle: ytHandle,
        connected: true,
        requireApproval: existingYt?.requireApproval ?? true,
        defaultHashtags: existingYt?.defaultHashtags || '#Shorts #Reels',
      };
      await persistPlatformConnection(connectedUser.uid, nextYtConn).catch(() => {
        // Channel stays connected in-session even if Firestore profile sync lags
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not connect YouTube channel.';
      setYoutubeError(msg);
    } finally {
      setYoutubeConnecting(false);
    }
  };

  const handleDisconnectYouTube = async () => {
    clearYouTubeAccessToken();
    setYoutubeChannel(null);
    setYoutubeError('');
    const existingYt = platforms.find((p) => p.platform === 'youtube');
    if (existingYt) {
      const nextYtConn: PlatformConnection = { ...existingYt, connected: false };
      setPlatforms((prev) => prev.map((p) => (p.platform === 'youtube' ? nextYtConn : p)));
      if (user) {
        await persistPlatformConnection(user.uid, nextYtConn).catch(() => {
          // ignore disconnect sync error
        });
      }
    }
  };

  const handleLoadSampleToCloud = async () => {
    if (!user) return;
    setLoadingData(true);
    try {
      const seeded = await seedSampleWorkspaceInFirestore(user.uid);
      setProjects(seeded.projects);
      setReels(seeded.reels);
      setPlatforms(seeded.platforms);
      setActiveReelId(seeded.reels[0]?.id || '');
    } finally {
      setLoadingData(false);
    }
  };

  const handleUpdateReel = async (updated: ReelRecord) => {
    const prevReel = reels.find((r) => r.id === updated.id);
    setReels((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));

    if (!user || updated.status === 'published') return;

    // Schedule vs content split to match Firestore action-based update rules
    const scheduleChanged =
      prevReel &&
      (prevReel.scheduledDate !== updated.scheduledDate ||
        prevReel.scheduledTime !== updated.scheduledTime ||
        prevReel.platforms.join(',') !== updated.platforms.join(','));

    if (scheduleChanged) {
      await persistReelSchedule(
        user.uid,
        updated.id,
        updated.scheduledDate,
        updated.scheduledTime,
        updated.platforms,
        updated
      );
      return;
    }

    const existingTimer = contentSaveTimers.current.get(updated.id);
    if (existingTimer) window.clearTimeout(existingTimer);
    const timerId = window.setTimeout(() => {
      contentSaveTimers.current.delete(updated.id);
      void persistReelContent(user.uid, updated).catch((error) => {
        console.warn('Could not sync reel changes to cloud:', error);
      });
    }, 1000);
    contentSaveTimers.current.set(updated.id, timerId);
  };

  const handleCreateGeneratedBatch = async (
    project: LongVideoProject,
    newReels: ReelRecord[]
  ) => {
    setProjects((prev) => [project, ...prev]);
    setReels((prev) => [...newReels, ...prev]);
    if (newReels[0]) setActiveReelId(newReels[0].id);
    if (user) {
      await saveGeneratedBatch(user.uid, project, newReels);
    }
  };

  const handleSubmitForApproval = async (reelId: string) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target || target.status === 'published') return;
    const updated: ReelRecord = {
      ...target,
      status: 'pending_approval',
      approvalGranted: false,
    };
    setReels((prev) => prev.map((r) => (r.id === reelId ? updated : r)));
    if (user) await persistReelStatusAction(user.uid, updated);
  };

  const handleApproveReel = async (
    reelId: string,
    selectedPlatforms: SocialPlatform[],
    reviewNote: string,
    publishNow: boolean,
    scheduledDate?: string,
    scheduledTime?: string
  ) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target || target.status === 'published') return;

    const updated: ReelRecord = {
      ...target,
      platforms: selectedPlatforms,
      reviewNote,
      approvalGranted: true,
      status: publishNow ? 'published' : 'approved',
      scheduledDate: scheduledDate || target.scheduledDate,
      scheduledTime: scheduledTime || target.scheduledTime,
      views: publishNow && target.views === 0 ? 1240 : target.views,
      likes: publishNow && target.likes === 0 ? 94 : target.likes,
      comments: publishNow && target.comments === 0 ? 11 : target.comments,
      shares: publishNow && target.shares === 0 ? 18 : target.shares,
      watchRate: publishNow && target.watchRate === 0 ? 64 : target.watchRate,
    };

    setReels((prev) => prev.map((r) => (r.id === reelId ? updated : r)));
    if (user) await persistReelStatusAction(user.uid, updated);
  };

  const handleReturnToDraft = async (reelId: string, reviewNote: string) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target || target.status === 'published') return;
    const updated: ReelRecord = {
      ...target,
      status: 'draft',
      approvalGranted: false,
      reviewNote,
    };
    setReels((prev) => prev.map((r) => (r.id === reelId ? updated : r)));
    if (user) await persistReelStatusAction(user.uid, updated);
  };

  const handleDeleteReel = async (reelId: string) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target) return;
    const remaining = reels.filter((r) => r.id !== reelId);
    setReels(remaining);
    if (activeReelId === reelId) setActiveReelId(remaining[0]?.id || '');
    const timer = contentSaveTimers.current.get(reelId);
    if (timer) {
      window.clearTimeout(timer);
      contentSaveTimers.current.delete(reelId);
    }
    if (user) await removeReel(user.uid, reelId);
  };

  const handleDeleteReels = async (reelIds: string[]) => {
    if (reelIds.length === 0) return;
    const idSet = new Set(reelIds);
    const remaining = reels.filter((r) => !idSet.has(r.id));
    setReels(remaining);
    if (idSet.has(activeReelId)) setActiveReelId(remaining[0]?.id || '');
    for (const id of reelIds) {
      const timer = contentSaveTimers.current.get(id);
      if (timer) {
        window.clearTimeout(timer);
        contentSaveTimers.current.delete(id);
      }
    }
    if (user) await removeReelsBatch(user.uid, reelIds);
  };

  const handleRescheduleReel = async (reelId: string, date: string, time: string) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target || target.status === 'published') return;
    const updated: ReelRecord = { ...target, scheduledDate: date, scheduledTime: time };
    setReels((prev) => prev.map((r) => (r.id === reelId ? updated : r)));
    if (user) {
      await persistReelSchedule(user.uid, reelId, date, time, updated.platforms, updated);
    }
  };

  const handleApplySchedulePlan = async (
    updates: Array<{ id: string; scheduledDate: string; scheduledTime: string }>
  ) => {
    const updateMap = new Map(updates.map((u) => [u.id, u]));
    const nextList = reels.map((r) => {
      const hit = updateMap.get(r.id);
      if (!hit || r.status === 'published') return r;
      return {
        ...r,
        scheduledDate: hit.scheduledDate,
        scheduledTime: hit.scheduledTime,
      };
    });
    setReels(nextList);

    if (user) {
      for (const hit of updates) {
        const match = nextList.find((r) => r.id === hit.id);
        if (match && match.status !== 'published') {
          await persistReelSchedule(
            user.uid,
            match.id,
            match.scheduledDate,
            match.scheduledTime,
            match.platforms,
            match
          );
        }
      }
    }
  };

  const handleUpdatePlatform = async (nextConn: PlatformConnection) => {
    setPlatforms((prev) => prev.map((p) => (p.platform === nextConn.platform ? nextConn : p)));
    if (user) {
      await persistPlatformConnection(user.uid, nextConn);
    }
  };

  const handleUpdateReelSchedule = async (
    reelId: string,
    date: string,
    time: string,
    nextPlatforms: SocialPlatform[]
  ) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target || target.status === 'published') return;
    const updated: ReelRecord = {
      ...target,
      scheduledDate: date,
      scheduledTime: time,
      platforms: nextPlatforms,
    };
    setReels((prev) => prev.map((r) => (r.id === reelId ? updated : r)));
    if (user) {
      await persistReelSchedule(user.uid, reelId, date, time, nextPlatforms, updated);
    }
  };

  const handleResetPlatforms = async () => {
    const defaults = createDefaultPlatforms(currentOwnerId);
    setPlatforms(defaults);
    if (user) {
      await resetAllPlatformsInFirestore(user.uid, defaults);
    }
  };

  const handleEnforceApprovalAll = async () => {
    const updatedList = platforms.map((p) => ({ ...p, requireApproval: true }));
    setPlatforms(updatedList);
    if (user) {
      for (const conn of updatedList) {
        await persistPlatformConnection(user.uid, conn);
      }
    }
  };

  const handleSaveBrandTemplate = async (
    name: string,
    handle: string,
    style: ReelRecord['captionStyle']
  ) => {
    const tpl: BrandTemplate = {
      id: `tpl_${Date.now()}`,
      ownerId: user?.uid || 'preview',
      name,
      handle,
      captionStyle: { ...style },
    };
    setBrandTemplates((prev) => [tpl, ...prev]);
    if (user) await saveBrandTemplate(user.uid, tpl);
  };

  const handleDeleteBrandTemplate = async (templateId: string) => {
    setBrandTemplates((prev) => prev.filter((t) => t.id !== templateId));
    if (user) await removeBrandTemplate(user.uid, templateId);
  };

  const handleApplyTemplateToAll = async (tpl: BrandTemplate) => {
    const updated = reels.map((r) => ({
      ...r,
      captionStyle: {
        ...tpl.captionStyle,
        brandWatermark: tpl.handle || tpl.captionStyle.brandWatermark || '',
      },
    }));
    setReels(updated);
    if (user) {
      for (const r of updated) {
        if (r.status !== 'published') {
          await persistReelContent(user.uid, r);
        }
      }
    }
  };

  const handleSaveFinalVideo = async (record: SavedVideoRecord, blob: Blob) => {
    await saveVideoToLibrary(record, blob);
    setSavedVideos((prev) => [record, ...prev.filter((v) => v.id !== record.id)]);
  };

  const handleEditSavedVideoInStudio = async (video: SavedVideoRecord) => {
    const existing = reels.find((r) => r.id === video.reelId);
    if (existing) {
      setActiveReelId(existing.id);
      setActiveView('studio');
      return;
    }

    const blob = await getSavedVideoBlob(video.id).catch(() => null);
    const objectUrl = blob && video.sourceType === 'uploaded' ? URL.createObjectURL(blob) : undefined;
    const baseStyle = {
      fontFamily: '"Plus Jakarta Sans", sans-serif',
      fontSize: video.captionStyle?.fontSize ?? 32,
      textColor: video.captionStyle?.textColor ?? '#FFFFFF',
      accentColor: video.captionStyle?.accentColor ?? '#FACC15',
      preset: video.captionStyle?.preset ?? ('clean_box' as const),
      alignment: video.captionStyle?.alignment ?? ('center' as const),
      placement: 'bottom' as const,
      verticalOffset: video.captionStyle?.verticalOffset ?? 76,
      brandWatermark: video.captionStyle?.brandWatermark ?? '',
      aspectRatio: video.aspectRatio,
      fitMode: video.fitMode ?? 'contain_blur',
      focalX: video.focalX ?? 50,
      focalY: video.focalY ?? 45,
      videoScale: video.videoScale ?? 100,
      audioPreset: video.audioPreset ?? 'studio_voice',
      animation: 'pop' as const,
    };
    const startSec = video.startSec ?? 0;
    const durationSec = Math.max(5, Math.round(video.durationSec || 30));
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.slice(0, 10);
    const rebuiltReel: ReelRecord = {
      id: video.reelId || `reel_saved_${video.id}`,
      ownerId: currentOwnerId,
      projectId: projects[0]?.id || `proj_saved_${video.id}`,
      title: video.title,
      hook: video.captions?.[0]?.text || video.title,
      description: '',
      startSec,
      endSec: startSec + durationSec,
      durationSec,
      thumbnailUrl: video.thumbnailUrl || '',
      status: 'draft',
      scheduledDate: todayDate,
      scheduledTime: '10:00',
      platforms: ['instagram', 'youtube'],
      approvalGranted: false,
      reviewNote: '',
      captionStyle: baseStyle,
      captions: Array.isArray(video.captions) ? video.captions : [],
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      watchRate: 0,
      localVideoUrl: objectUrl,
      sourceIsAudio: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setReels((prev) => [rebuiltReel, ...prev]);
    setActiveReelId(rebuiltReel.id);
    setActiveView('studio');
  };

  const handleToggleKeepSavedVideo = async (id: string, kept: boolean) => {
    const updated = await setSavedVideoKept(id, kept);
    if (updated) {
      setSavedVideos((prev) => prev.map((v) => (v.id === id ? updated : v)));
    }
  };

  const handleDeleteSavedVideo = async (id: string) => {
    await deleteSavedVideo(id);
    setSavedVideos((prev) => prev.filter((v) => v.id !== id));
  };

  const handleSaveDownloadedVideo = async (record: DownloadedVideoRecord, blob: Blob) => {
    await saveDownloadedVideo(record, blob);
    setDownloadedVideos((prev) => [record, ...prev.filter((v) => v.id !== record.id)]);
  };

  const handleDeleteDownloadedVideo = async (id: string) => {
    await deleteDownloadedVideo(id);
    setDownloadedVideos((prev) => prev.filter((v) => v.id !== id));
  };

  const handleUseDownloadedForShorts = async (video: DownloadedVideoRecord) => {
    const blob = await getDownloadedVideoBlob(video.id);
    if (!blob && !(video.sourceType === 'youtube' && video.youtubeVideoId && !video.hasOriginalMedia)) {
      throw new Error('Could not read that saved video file from local storage.');
    }
    const objectUrl = blob ? URL.createObjectURL(blob) : '';
    setIncomingDownloadedSource({
      nonce: Date.now(),
      record: video,
      blob,
      objectUrl,
    });
    setActiveView('studio');
  };

  const handleAttachSourceVideo = async (reelId: string, file: File) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target) return;
    const objectUrl = URL.createObjectURL(file);
    await saveSourceVideoBlob(target.projectId, currentOwnerId, file.name, file).catch((err) => {
      console.warn('Could not persist attached source video:', err);
    });
    // Also save offline attached file into Downloaded videos library
    void captureVideoMetadataAndThumbnail(file)
      .then((meta) => {
        const nowIso = new Date().toISOString();
        const title =
          file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[_-]+/g, ' ')
            .trim() || file.name;
        return handleSaveDownloadedVideo(
          {
            id: `dl_up_${target.projectId}`,
            ownerId: currentOwnerId,
            title,
            sourceType: 'upload',
            fileName: file.name,
            mimeType: file.type || 'video/mp4',
            fileSizeBytes: file.size,
            durationSec: meta.durationSec || Math.round(target.durationSec || 30),
            width: meta.width || 1280,
            height: meta.height || 720,
            thumbnailUrl: meta.thumbnailUrl,
            hasOriginalMedia: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          file
        );
      })
      .catch((err) => console.warn('Could not mirror attached file to Downloaded videos:', err));
    const isAudio = isAudioFileOrMime(file.name, file.type);
    setProjects((prev) =>
      prev.map((p) =>
        p.id === target.projectId ? { ...p, localVideoUrl: objectUrl, sourceIsAudio: isAudio } : p
      )
    );
    setReels((prev) =>
      prev.map((r) =>
        r.projectId === target.projectId || r.id === reelId
          ? { ...r, localVideoUrl: objectUrl, sourceIsAudio: isAudio }
          : r
      )
    );
  };

  const handleAttachVisualMedia = async (reelId: string, file: File) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target) return;
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.name);
    if (!isImage && !isVideo) {
      throw new Error('Choose an image (JPG, PNG, WebP) or video (MP4, MOV, WebM) file.');
    }
    const mediaType: 'image' | 'video' = isImage ? 'image' : 'video';
    const objectUrl = URL.createObjectURL(file);
    await saveVisualMediaBlob(target.id, currentOwnerId, file.name, mediaType, file).catch((err) => {
      console.warn('Could not persist background media:', err);
    });
    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? {
              ...r,
              visualMediaUrl: objectUrl,
              visualMediaType: mediaType,
              visualMediaName: file.name,
            }
          : r
      )
    );
  };

  const handleRemoveVisualMedia = async (reelId: string) => {
    const target = reels.find((r) => r.id === reelId);
    if (!target) return;
    await deleteVisualMediaBlob(target.id).catch((err) => {
      console.warn('Could not remove background media:', err);
    });
    await deleteVisualMediaBlob(target.projectId).catch(() => {
      // ignore if project-scoped entry didn't exist
    });
    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? {
              ...r,
              visualMediaUrl: undefined,
              visualMediaType: undefined,
              visualMediaName: undefined,
            }
          : r
      )
    );
  };

  const pendingCount = useMemo(
    () => reels.filter((r) => r.status === 'pending_approval').length,
    [reels]
  );
  const downloadedCount = downloadedVideos.length;
  const savedCount = savedVideos.length;

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full bg-[#0D111A] text-slate-300">
      <div
        className={`h-16 flex items-center border-b border-white/[0.08] ${
          collapsed ? 'justify-center px-2' : 'justify-between px-5'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setActiveView('studio');
            setMobileMenuOpen(false);
          }}
          title="Reel Creator"
          className="flex items-center gap-2.5 text-white whitespace-nowrap shrink-0 cursor-pointer group"
        >
          <span className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105">
            <svg viewBox="0 0 20 20" fill="none" className="w-4 h-4 text-white" aria-hidden="true">
              <rect x="2.5" y="4" width="15" height="12" rx="2" stroke="currentColor" strokeWidth="1.8" />
              <path d="M8 7.5L13 10L8 12.5V7.5Z" fill="currentColor" />
            </svg>
          </span>
          {!collapsed && (
            <span
              className="text-[17px] font-bold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Reel Creator
            </span>
          )}
        </button>

        {!collapsed && (
          <button
            type="button"
            aria-label="Minimize navigation bar"
            title="Minimize sidebar"
            onClick={toggleSidebarCollapsed}
            className="hidden lg:inline-flex p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className={`flex-1 py-5 space-y-1 ${collapsed ? 'px-2' : 'px-3'}`}>
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = activeView === id;
          return (
            <button
              key={id}
              type="button"
              title={collapsed ? label : undefined}
              aria-label={label}
              onClick={() => {
                setActiveView(id);
                setMobileMenuOpen(false);
                if (id !== 'approvals') setFocusApprovalId(null);
              }}
              className={`w-full flex items-center rounded-lg text-[13.5px] font-medium transition-all duration-150 whitespace-nowrap cursor-pointer relative ${
                collapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
              } ${
                active
                  ? 'bg-white/[0.11] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-500'}`} />
                {!collapsed && <span className="truncate">{label}</span>}
              </span>
              {!collapsed && id === 'approvals' && pendingCount > 0 && (
                <span
                  className={`text-xs font-mono tabular-nums ${
                    active ? 'text-blue-300 font-semibold' : 'text-amber-400 font-medium'
                  }`}
                >
                  {pendingCount}
                </span>
              )}
              {!collapsed && id === 'downloads' && downloadedCount > 0 && (
                <span
                  className={`text-xs font-mono tabular-nums ${
                    active ? 'text-blue-300 font-semibold' : 'text-slate-400 font-medium'
                  }`}
                >
                  {downloadedCount}
                </span>
              )}
              {!collapsed && id === 'saved' && savedCount > 0 && (
                <span
                  className={`text-xs font-mono tabular-nums ${
                    active ? 'text-blue-300 font-semibold' : 'text-slate-400 font-medium'
                  }`}
                >
                  {savedCount}
                </span>
              )}
              {collapsed && id === 'approvals' && pendingCount > 0 && (
                <span className="absolute top-1.5 right-2 text-[9px] font-mono font-bold text-amber-400 leading-none">
                  {pendingCount}
                </span>
              )}
              {collapsed && id === 'downloads' && downloadedCount > 0 && (
                <span className="absolute top-1.5 right-2 text-[9px] font-mono font-bold text-blue-300 leading-none">
                  {downloadedCount}
                </span>
              )}
              {collapsed && id === 'saved' && savedCount > 0 && (
                <span className="absolute top-1.5 right-2 text-[9px] font-mono font-bold text-blue-300 leading-none">
                  {savedCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {collapsed && (
        <div className="px-2 pb-3 flex justify-center">
          <button
            type="button"
            aria-label="Expand navigation bar"
            title="Expand sidebar"
            onClick={toggleSidebarCollapsed}
            className="w-10 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className={`border-t border-white/[0.08] ${collapsed ? 'p-2.5 flex justify-center' : 'p-4 space-y-3'}`}>
        {user ? (
          collapsed ? (
            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${user.email || 'Account'})`}
              aria-label="Sign out"
              className="w-9 h-9 rounded-full overflow-hidden ring-1 ring-white/15 cursor-pointer hover:ring-blue-400 transition-all"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="w-full h-full bg-blue-600 text-white flex items-center justify-center text-xs font-semibold">
                  {(user.displayName || user.email || 'C')[0].toUpperCase()}
                </span>
              )}
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover shrink-0 bg-slate-800 ring-1 ring-white/15"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-semibold shrink-0">
                    {(user.displayName || user.email || 'C')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {user.displayName || 'Creator'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="p-1.5 text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0 rounded-md hover:bg-white/[0.08]"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )
        ) : collapsed ? (
          <button
            type="button"
            onClick={handleSignIn}
            title="Sign in with Google"
            aria-label="Sign in with Google"
            className="w-10 h-10 rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <LogIn className="w-4 h-4" />
          </button>
        ) : (
          <div className="rounded-xl bg-white/[0.05] border border-white/[0.08] p-3.5 space-y-2.5">
            <p className="text-xs text-slate-300 leading-snug">
              Preview mode. Sign in to save reels, templates, and schedules to your account.
            </p>
            <button
              type="button"
              onClick={handleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in with Google
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F3F4F7] text-slate-900 flex">
      {/* Desktop Collapsible Sidebar (LNB) */}
      <aside
        className={`hidden lg:block shrink-0 bg-[#0D111A] sticky top-0 h-screen border-r border-slate-900 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[264px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] lg:hidden flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[260px] max-w-[82vw] bg-[#0D111A] h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb left, 1 primary action right */}
        <header className="h-16 bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label={sidebarCollapsed ? 'Expand navigation bar' : 'Minimize navigation bar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Minimize sidebar'}
              onClick={toggleSidebarCollapsed}
              className="hidden lg:inline-flex p-1.5 -ml-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 whitespace-nowrap truncate">
              <span className="hidden sm:inline">Workspace</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900">{VIEW_TITLES[activeView]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {authError && (
              <span className="hidden md:inline text-xs text-red-600 max-w-[240px] truncate">
                {authError}
              </span>
            )}
            <button
              type="button"
              onClick={() => openHelpFor(`view_${activeView}` as FeatureGuideId)}
              title="Open help guide for this feature"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-blue-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5 text-blue-600" />
              <span className="hidden sm:inline">Help</span>
            </button>
            {user && reels.length === 0 && !loadingData ? (
              <button
                type="button"
                onClick={handleLoadSampleToCloud}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                Load sample workspace
              </button>
            ) : !user ? (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                Sign in with Google
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('approvals')}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                Review queue ({pendingCount})
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 sm:p-7 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadingData ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-10 bg-slate-200/80 rounded-lg w-56" />
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="h-[460px] bg-slate-200/70 rounded-2xl" />
                <div className="h-[460px] bg-slate-200/70 rounded-2xl" />
                <div className="h-[460px] bg-slate-200/70 rounded-2xl" />
              </div>
            </div>
          ) : (
            <div
              key={`${activeView}_${helpResetNonce}`}
              className={activeView === 'analytics' ? 'space-y-4' : 'view-enter space-y-4'}
            >
              <FeatureHelpBanner
                guideId={`view_${activeView}` as FeatureGuideId}
                compact
                onOpenAllGuides={openHelpFor}
              />
              {activeView === 'studio' ? (
                <StudioView
                  projects={projects}
                  reels={reels}
                  brandTemplates={brandTemplates}
                  activeReelId={activeReelId}
                  activeMonthKey={activeMonthKey}
                  ownerId={user?.uid || 'preview'}
                  onSelectReel={setActiveReelId}
                  onUpdateReel={handleUpdateReel}
                  onApplyTemplateToAll={handleApplyTemplateToAll}
                  onSaveBrandTemplate={handleSaveBrandTemplate}
                  onDeleteBrandTemplate={handleDeleteBrandTemplate}
                  onCreateGeneratedBatch={handleCreateGeneratedBatch}
                  onSubmitForApproval={handleSubmitForApproval}
                  onDeleteReel={handleDeleteReel}
                  onDeleteReels={handleDeleteReels}
                  onOpenCalendar={() => setActiveView('calendar')}
                  onOpenThumbnails={() => setActiveView('thumbnails')}
                  onSaveVideo={handleSaveFinalVideo}
                  onOpenSavedVideos={() => setActiveView('saved')}
                  onAttachSourceVideo={handleAttachSourceVideo}
                  onAttachVisualMedia={handleAttachVisualMedia}
                  onRemoveVisualMedia={handleRemoveVisualMedia}
                  onSaveToDownloads={handleSaveDownloadedVideo}
                  onOpenDownloadedVideos={() => setActiveView('downloads')}
                  incomingDownloadedSource={incomingDownloadedSource}
                  onClearIncomingSource={handleClearIncomingSource}
                />
              ) : activeView === 'downloads' ? (
                <DownloadedVideosView
                  videos={downloadedVideos}
                  ownerId={currentOwnerId}
                  isLoading={loadingDownloadedVideos}
                  onSaveDownloadedVideo={handleSaveDownloadedVideo}
                  onDeleteDownloadedVideo={handleDeleteDownloadedVideo}
                  onUseForShorts={handleUseDownloadedForShorts}
                  onOpenStudio={() => setActiveView('studio')}
                />
              ) : activeView === 'saved' ? (
                <SavedVideosView
                  videos={savedVideos}
                  reels={reels}
                  isLoading={loadingSavedVideos}
                  youtubeChannel={youtubeChannel}
                  youtubeConnecting={youtubeConnecting}
                  onConnectYouTube={handleConnectYouTube}
                  onOpenPlatforms={() => setActiveView('platforms')}
                  onToggleKeep={handleToggleKeepSavedVideo}
                  onDelete={handleDeleteSavedVideo}
                  onEditInStudio={handleEditSavedVideoInStudio}
                  onOpenStudio={() => setActiveView('studio')}
                />
              ) : activeView === 'calendar' ? (
                <CalendarView
                  reels={reels}
                  activeMonthDate={activeMonthDate}
                  onChangeMonth={setActiveMonthDate}
                  onEditInStudio={(id) => {
                    setActiveReelId(id);
                    setActiveView('studio');
                  }}
                  onOpenApprovals={(id) => {
                    setFocusApprovalId(id);
                    setActiveView('approvals');
                  }}
                  onRescheduleReel={handleRescheduleReel}
                  onApplySchedulePlan={handleApplySchedulePlan}
                  onDeleteReel={handleDeleteReel}
                />
              ) : activeView === 'approvals' ? (
                <ApprovalsView
                  reels={reels}
                  initialFocusId={focusApprovalId}
                  onApproveReel={handleApproveReel}
                  onReturnToDraft={handleReturnToDraft}
                  onDeleteReel={handleDeleteReel}
                  onEditInStudio={(id) => {
                    setActiveReelId(id);
                    setActiveView('studio');
                  }}
                />
              ) : activeView === 'thumbnails' ? (
                <ThumbnailStudioView reels={reels} activeReelId={activeReelId} />
              ) : activeView === 'analytics' ? (
                <AnalyticsView
                  reels={reels}
                  onOpenStudio={(id) => {
                    setActiveReelId(id);
                    setActiveView('studio');
                  }}
                />
              ) : (
                <PlatformsView
                  platforms={platforms}
                  reels={reels}
                  onUpdatePlatform={handleUpdatePlatform}
                  onResetPlatforms={handleResetPlatforms}
                  onEnforceApprovalAll={handleEnforceApprovalAll}
                  onUpdateReelSchedule={handleUpdateReelSchedule}
                  onOpenApprovals={(id) => {
                    setFocusApprovalId(id);
                    setActiveView('approvals');
                  }}
                  onOpenCalendar={() => setActiveView('calendar')}
                  youtubeChannel={youtubeChannel}
                  youtubeConnecting={youtubeConnecting}
                  youtubeError={youtubeError}
                  userEmail={user?.email || undefined}
                  onConnectYouTube={handleConnectYouTube}
                  onDisconnectYouTube={handleDisconnectYouTube}
                />
              )}
            </div>
          )}
        </main>
      </div>
      <DownloadTray />
      <HelpGuideModal
        open={helpOpen}
        initialGuideId={helpGuideId}
        onClose={() => setHelpOpen(false)}
        onResetTips={() => setHelpResetNonce((n) => n + 1)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
