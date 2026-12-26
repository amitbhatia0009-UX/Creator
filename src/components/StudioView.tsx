import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AudioLines,
  BookmarkPlus,
  Captions,
  CaptionsOff,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  Film,
  GripHorizontal,
  Image as ImageIcon,
  ImagePlus,
  Keyboard,
  Languages,
  Link2,
  ListTree,
  Loader2,
  Maximize2,
  Mic,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Send,
  Shapes,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
  Video as VideoIcon,
  Volume2,
  VolumeX,
  Wand2,
  Waves,
  ChevronLeft,
  ChevronRight,
  Lock,
  Unlock,
  Palette,
  SlidersHorizontal,
  FolderOpen,
  X,
} from 'lucide-react';
import {
  ASPECT_RATIO_OPTIONS,
  AUDIO_PRESET_OPTIONS,
  CAPTION_ANIMATION_OPTIONS,
  CAPTION_FONT_OPTIONS,
  DUB_LANGUAGES,
  DUB_VOICES,
  PLATFORM_META,
  STARTER_BRAND_TEMPLATES,
  STATUS_META,
  type AudioPreset,
  type BrandTemplate,
  type CaptionAlignment,
  type CaptionAnimation,
  type CaptionPlacement,
  type CaptionPreset,
  type CaptionSegment,
  type LongVideoProject,
  type ReelRecord,
  type SocialPlatform,
  type VideoFitMode,
} from '../types';
import { buildSrtContent, clampNumber, formatTimecode, parseTimecodeToSeconds } from '../lib/validation';
import { extractAudioBase64 } from '../lib/audioExtract';
import { renderEnhancedWav } from '../lib/audioMaster';
import { ReelCanvasPreview } from './ReelCanvasPreview';
import { ColorPanel } from './ColorPanel';
import {
  extractGradientConfig,
  GRADIENT_POSITION_OPTIONS,
  GRADIENT_STYLE_OPTIONS,
  GRADIENT_SWATCHES,
} from '../lib/gradient';
import { STUDIO_MEDIA } from '../data/seedData';
import { readHiddenCaptionIds, setReelCaptionsVisible } from '../lib/captionPrefs';
import {
  buildAutoSfxCues,
  DEFAULT_SFX_PREFS,
  isCustomSfxId,
  playSfxPreview,
  readReelSfxPrefs,
  SFX_CATEGORY_META,
  SFX_LIBRARY,
  writeReelSfxPrefs,
  type ReelSfxPrefs,
  type SfxAutoSyncMode,
  type SfxCategory,
  type SfxCue,
  type SfxId,
} from '../lib/audioSfx';
import {
  buildCustomSfxMixWav,
  DEFAULT_MIXER_PREFS,
  deleteCustomSfx,
  getCustomSfxBlob,
  listCustomSfx,
  playCustomSfxBlob,
  readReelMixerPrefs,
  saveCustomSfxFile,
  writeReelMixerPrefs,
  type CustomSfxRecord,
  type ReelMixerPrefs,
} from '../lib/customSfxStore';
import {
  DEFAULT_MUSIC_PREFS,
  getDuckAttackMs,
  getMusicTrackMeta,
  isCustomMusicId,
  MUSIC_LIBRARY,
  readReelMusicPrefs,
  resolveMusicBlobForExport,
  startCustomMusicPlayback,
  startMusicPlayback,
  stripCustomMusicPrefix,
  writeReelMusicPrefs,
  type DuckSmoothness,
  type MusicPlaybackHandle,
  type MusicTrackId,
  type ReelMusicPrefs,
} from '../lib/backgroundMusic';
import {
  deleteCustomMusic,
  getCustomMusicBlob,
  listCustomMusic,
  MAX_CUSTOM_MUSIC_BYTES,
  saveCustomMusicFile,
  type CustomMusicRecord,
} from '../lib/customMusicStore';
import {
  deleteBrandKit,
  readBrandKits,
  saveBrandKit,
  type BrandKit,
} from '../lib/brandKitsStore';
import { SfxWaveformModal } from './SfxWaveformModal';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { StudioTimeline, type TimelineSfxOption } from './StudioTimeline';
import { AudioMixerPanel } from './AudioMixerPanel';
import { FeatureHelpBanner } from './FeatureHelpBanner';
import { SocialPlatformLogo } from './SocialPlatformLogo';
import { getRatioWireframeClass, SOCIAL_RESIZE_SPECS } from '../lib/socialResizePresets';
import type { FeatureGuideId } from '../lib/featureGuides';
import {
  readReelBroll,
  writeReelBroll,
  type BrollCandidate,
  type BrollClip,
  type BrollPreference,
} from '../lib/brollStore';
import {
  captureVideoMetadataAndThumbnail,
  isAudioFileOrMime,
  saveSourceVideoBlob,
  saveVisualMediaBlob,
  type DownloadedVideoRecord,
  type SavedVideoRecord,
} from '../lib/savedVideosStore';
import { renderCardViaServer, stageCardRenderViaServer, stageReelViaServer } from '../lib/videoRender';
import { registerStagedDownload, stageAndDownloadBlob } from '../lib/download';
import {
  formatChapterDuration,
  formatChaptersForYouTube,
  formatYouTubeTimestamp,
  readStoredChapters,
  writeStoredChapters,
  type VideoChapter,
} from '../lib/chaptersStore';
import {
  createBlankSceneClip,
  DEFAULT_SEQUENCE,
  deleteTimelineBlob,
  isAudioFile,
  isImageFile,
  isVideoFile,
  probeMediaDuration,
  readReelTimelineSequence,
  rehydrateTimelineSequence,
  saveTimelineBlob,
  SCENE_COLOR_SWATCHES,
  writeReelTimelineSequence,
  type ReelTimelineSequence,
  type TimelineAudioClip,
  type TimelineVideoClip,
} from '../lib/timelineClipsStore';

export interface IncomingDownloadedSource {
  nonce: number;
  record: DownloadedVideoRecord;
  blob: Blob | null;
  objectUrl: string;
}

interface StudioViewProps {
  projects: LongVideoProject[];
  reels: ReelRecord[];
  brandTemplates: BrandTemplate[];
  activeReelId: string;
  activeMonthKey: string;
  onSelectReel: (id: string) => void;
  onUpdateReel: (reel: ReelRecord) => Promise<void> | void;
  onApplyTemplateToAll: (template: BrandTemplate) => Promise<void> | void;
  onSaveBrandTemplate: (name: string, handle: string, style: ReelRecord['captionStyle']) => Promise<void> | void;
  onDeleteBrandTemplate: (templateId: string) => Promise<void> | void;
  onCreateGeneratedBatch: (project: LongVideoProject, newReels: ReelRecord[]) => Promise<void> | void;
  onSubmitForApproval: (reelId: string) => Promise<void> | void;
  onDeleteReel: (reelId: string) => Promise<void> | void;
  onDeleteReels: (reelIds: string[]) => Promise<void> | void;
  ownerId: string;
  onOpenCalendar: () => void;
  onOpenThumbnails: () => void;
  onSaveVideo?: (record: SavedVideoRecord, blob: Blob) => Promise<void> | void;
  onOpenSavedVideos?: () => void;
  onAttachSourceVideo?: (reelId: string, file: File) => Promise<void> | void;
  onAttachVisualMedia?: (reelId: string, file: File) => Promise<void> | void;
  onRemoveVisualMedia?: (reelId: string) => Promise<void> | void;
  onSaveToDownloads?: (record: DownloadedVideoRecord, blob: Blob) => Promise<void> | void;
  onOpenDownloadedVideos?: () => void;
  incomingDownloadedSource?: IncomingDownloadedSource | null;
  onClearIncomingSource?: () => void;
}

const PRESET_OPTIONS: Array<{ id: CaptionPreset; label: string; description: string }> = [
  { id: 'highlight_active', label: 'Highlight word', description: 'Accent badge behind the emphasized word' },
  { id: 'clean_box', label: 'Clean box', description: 'Dark rounded background behind captions' },
  { id: 'box_highlight', label: 'Clean box + Highlight word', description: 'Dark rounded box with accent-highlighted active word' },
  { id: 'bold_outline', label: 'Bold outline', description: 'Heavy crisp dark stroke for bright footage' },
  { id: 'outline_highlight', label: 'Bold outline + Highlight word', description: 'Thick dark stroke with accent-highlighted word' },
  { id: 'minimal_shadow', label: 'Minimal shadow', description: 'Clean subtitle text with soft drop shadow' },
  { id: 'neon_glow', label: 'Neon glow', description: 'Glowing accent aura around text and key words' },
  { id: 'frosted_glass', label: 'Frosted glass', description: 'Translucent blurred glass card with key word badge' },
  { id: 'accent_box', label: 'Accent box', description: 'Solid accent-colored block behind captions' },
  { id: 'cinema_strip', label: 'Cinema strip', description: 'High-contrast dark bar with accent bottom rule' },
];

const TEXT_SWATCHES = ['#FFFFFF', '#F8FAFC', '#FEF08A', '#E2E8F0', '#93C5FD', '#FCA5A5', '#0F172A'];
const ACCENT_SWATCHES = ['#2563EB', '#3B82F6', '#7C3AED', '#16A34A', '#D97706', '#DC2626', '#EC4899', '#0F172A'];

const VARIATION_ANGLES = [
  { label: 'Max views & likes', prompt: 'Maximize views, watch completion, and likes using stronger hooks and tighter pacing' },
  { label: 'Contrarian hook', prompt: 'Open with bold counter-intuitive statements that stop scrolling immediately' },
  { label: 'Story cut', prompt: 'Reshape each variation into a compact curiosity-gap story with a crisp payoff' },
  { label: 'Fast listicle', prompt: 'Turn key points into punchy rapid-fire takeaway captions for quick shares' },
];

const REEL_DURATION_PRESETS = [15, 30, 45, 60, 90] as const;

const QUICK_AI_PROMPTS = [
  'Remove filler words and tighten punchiness',
  'Switch to bold bounce captions for Reels',
  'Rewrite hook and description for LinkedIn',
];

export function StudioView({
  projects,
  reels,
  brandTemplates,
  activeReelId,
  activeMonthKey,
  onSelectReel,
  onUpdateReel,
  onApplyTemplateToAll,
  onSaveBrandTemplate,
  onDeleteBrandTemplate,
  onCreateGeneratedBatch,
  onSubmitForApproval,
  onDeleteReel,
  onDeleteReels,
  ownerId,
  onOpenCalendar,
  onOpenThumbnails,
  onSaveVideo,
  onOpenSavedVideos,
  onAttachSourceVideo,
  onAttachVisualMedia,
  onRemoveVisualMedia,
  onSaveToDownloads,
  onOpenDownloadedVideos,
  incomingDownloadedSource,
  onClearIncomingSource,
}: StudioViewProps) {
  const activeReel = useMemo(
    () => reels.find((r) => r.id === activeReelId) ?? reels[0] ?? null,
    [reels, activeReelId]
  );

  const [rightTab, setRightTab] = useState<'style' | 'reframe' | 'captions' | 'audio' | 'schedule'>('style');
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [seekSec, setSeekSec] = useState<number | null>(null);
  const [currentPlaySec, setCurrentPlaySec] = useState(0);
  const [hiddenCaptionIds, setHiddenCaptionIds] = useState<Set<string>>(() => readHiddenCaptionIds());
  const showActiveCaptions = activeReel ? !hiddenCaptionIds.has(activeReel.id) : true;
  const handleToggleReelCaptions = (reelId: string, next: boolean) => {
    const updated = setReelCaptionsVisible(reelId, next);
    setHiddenCaptionIds(new Set(updated));
  };
  const uploadedSourceFileRef = useRef<File | null>(null);

  // Source long-video importer state
  const [sourceOpen, setSourceOpen] = useState(false);
  const [importMode, setImportMode] = useState<'youtube' | 'upload'>('youtube');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isFetchingYoutube, setIsFetchingYoutube] = useState(false);
  const [youtubeMeta, setYoutubeMeta] = useState<{
    videoId: string;
    canonicalUrl: string;
    title: string;
    author: string;
    thumbnailUrl: string;
    durationSec: number;
    transcriptSource: 'captions' | 'description' | 'url_context' | 'none';
    captionLanguage?: string;
    warning?: string;
  } | null>(null);
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceTranscript, setSourceTranscript] = useState('');
  const [sourceDuration, setSourceDuration] = useState(600);
  const [sourceThumbnailUrl, setSourceThumbnailUrl] = useState('');
  const [targetReelCount, setTargetReelCount] = useState(5);
  const [targetReelDurationSec, setTargetReelDurationSec] = useState(30);
  const [customDurationDraft, setCustomDurationDraft] = useState('30');
  const [targetStartSec, setTargetStartSec] = useState(0);
  const [targetStartDraft, setTargetStartDraft] = useState('00:00');
  const [activeDurationDraft, setActiveDurationDraft] = useState('');
  const [activeStartDraft, setActiveStartDraft] = useState('00:00');
  const [editingDurationReelId, setEditingDurationReelId] = useState<string | null>(null);
  const [editingDurationValue, setEditingDurationValue] = useState('');
  const [editingStartValue, setEditingStartValue] = useState('00:00');
  const [autoAnalyzeOnUpload, setAutoAnalyzeOnUpload] = useState(true);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState('');
  const [uploadedSourceIsAudio, setUploadedSourceIsAudio] = useState(false);
  const bgVisualFileRef = useRef<File | null>(null);
  const bgVisualInputRef = useRef<HTMLInputElement | null>(null);
  const reframeVisualInputRef = useRef<HTMLInputElement | null>(null);
  const [bgVisualUrl, setBgVisualUrl] = useState('');
  const [bgVisualType, setBgVisualType] = useState<'image' | 'video' | null>(null);
  const [bgVisualName, setBgVisualName] = useState('');
  const [isAttachingReframeVisual, setIsAttachingReframeVisual] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [studioNotice, setStudioNotice] = useState('');
  const [studioError, setStudioError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [savedToDownloadsNotice, setSavedToDownloadsNotice] = useState('');

  // Reel Variations generator state
  const [variationsOpen, setVariationsOpen] = useState(false);
  const [variationSource, setVariationSource] = useState<'reel' | 'video'>('reel');
  const [variationCount, setVariationCount] = useState(3);
  const [variationGoal, setVariationGoal] = useState(VARIATION_ANGLES[0].prompt);
  const [isCreatingVariations, setIsCreatingVariations] = useState(false);
  const [variationError, setVariationError] = useState('');
  const [variationNotice, setVariationNotice] = useState('');
  const [engagementInsights, setEngagementInsights] = useState<
    Record<string, { label?: string; reason: string }>
  >({});

  // AI Auto-Chapters state
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [targetChapterCount, setTargetChapterCount] = useState<number>(0); // 0 = Auto
  const [isGeneratingChapters, setIsGeneratingChapters] = useState(false);
  const [chapterError, setChapterError] = useState('');
  const [chapterNotice, setChapterNotice] = useState('');
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [copiedChapters, setCopiedChapters] = useState(false);
  const activeChapterSource = useMemo(() => {
    const hasImporterTranscript = sourceTranscript.trim().length >= 15;
    if (hasImporterTranscript) {
      return {
        key: youtubeMeta?.videoId || sourceTitle || uploadedFileName || 'importer_video',
        title: sourceTitle.trim() || uploadedFileName || youtubeMeta?.title || 'Current source video',
        transcript: sourceTranscript.trim(),
        durationSec: Math.max(10, Math.round(sourceDuration || 600)),
        hasTranscript: true,
      };
    }
    const latestProject = projects[0];
    if (latestProject && (latestProject.transcript || '').trim().length >= 15) {
      return {
        key: latestProject.id,
        title: latestProject.title,
        transcript: latestProject.transcript.trim(),
        durationSec: Math.max(10, Math.round(latestProject.durationSec || 600)),
        hasTranscript: true,
      };
    }
    return {
      key: latestProject?.id || 'empty',
      title: sourceTitle.trim() || latestProject?.title || 'No source video loaded',
      transcript: '',
      durationSec: Math.max(10, Math.round(sourceDuration || latestProject?.durationSec || 600)),
      hasTranscript: false,
    };
  }, [sourceTranscript, sourceTitle, sourceDuration, uploadedFileName, youtubeMeta, projects]);
  const [autoChapters, setAutoChapters] = useState<VideoChapter[]>([]);

  useEffect(() => {
    if (!activeChapterSource.key || activeChapterSource.key === 'empty') {
      setAutoChapters([]);
      return;
    }
    setAutoChapters(readStoredChapters(activeChapterSource.key));
  }, [activeChapterSource.key]);

  const handleGenerateChapters = async () => {
    if (!activeChapterSource.hasTranscript) {
      setChapterError('Import a long video or paste a transcript first.');
      return;
    }
    setChapterError('');
    setChapterNotice('');
    setIsGeneratingChapters(true);
    try {
      const res = await fetch('/api/ai/generate-chapters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeChapterSource.title,
          transcript: activeChapterSource.transcript,
          durationSec: activeChapterSource.durationSec,
          targetChapters: targetChapterCount,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        chapters?: VideoChapter[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Could not generate chapters (${res.status})`);
      }
      const next = Array.isArray(data.chapters) ? data.chapters : [];
      setAutoChapters(next);
      writeStoredChapters(activeChapterSource.key, next);
      setSelectedChapterId(next[0]?.id ?? null);
      setChapterNotice(`Generated ${next.length} thematic chapters across ${formatTimecode(activeChapterSource.durationSec)}.`);
    } catch (err) {
      setChapterError(err instanceof Error ? err.message : 'Could not generate chapters.');
    } finally {
      setIsGeneratingChapters(false);
    }
  };

  const handleCopyChapterTimestamps = async () => {
    if (autoChapters.length === 0) return;
    const text = formatChaptersForYouTube(autoChapters);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedChapters(true);
      setChapterNotice('Copied YouTube chapter timestamps to clipboard.');
      window.setTimeout(() => setCopiedChapters(false), 2000);
    } catch {
      setChapterError('Could not copy automatically. Select and copy manually.');
    }
  };

  const handleUseChapterInImporter = (chapter: VideoChapter) => {
    const chDuration = Math.max(5, Math.min(120, Math.round(chapter.endSec - chapter.startSec)));
    if (!sourceTranscript.trim() && activeChapterSource.hasTranscript) {
      setSourceTitle(activeChapterSource.title);
      setSourceTranscript(activeChapterSource.transcript);
      setSourceDuration(activeChapterSource.durationSec);
    }
    setTargetStartSec(chapter.startSec);
    setTargetStartDraft(formatTimecode(chapter.startSec));
    setTargetReelDurationSec(chDuration);
    setCustomDurationDraft(String(chDuration));
    setChaptersOpen(false);
    setVariationsOpen(false);
    setSourceOpen(true);
    setStudioNotice(
      `Loaded chapter "${chapter.title}" (${formatYouTubeTimestamp(chapter.startSec)} – ${formatYouTubeTimestamp(chapter.endSec)}). Click Generate reels when ready.`
    );
  };

  // Multi-select & delete state
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmSingleDelete, setConfirmSingleDelete] = useState(false);

  // AI Editor state (no-code editing)
  const [aiCommand, setAiCommand] = useState('');
  const [isAiEditing, setIsAiEditing] = useState(false);
  const [aiEditSummary, setAiEditSummary] = useState('');
  const [aiEditError, setAiEditError] = useState('');
  const [undoSnapshot, setUndoSnapshot] = useState<ReelRecord | null>(null);

  // High-retention AI hook generator state
  const [hookStyle, setHookStyle] = useState<'mix' | 'curiosity' | 'contrarian' | 'story' | 'value'>('mix');
  const [hookOptions, setHookOptions] = useState<
    Array<{ text: string; angle: string; emphasisWord: string; reason: string }>
  >([]);
  const [isGeneratingHooks, setIsGeneratingHooks] = useState(false);
  const [hookError, setHookError] = useState('');

  // AI social post copy & hashtags state
  const [copyTone, setCopyTone] = useState<'punchy' | 'educational' | 'story' | 'bold'>('punchy');
  const [socialCopyResult, setSocialCopyResult] = useState<{
    postCaption: string;
    hashtags: string[];
    titleOptions: string[];
    bestTimeTip: string;
  } | null>(null);
  const [isGeneratingCopy, setIsGeneratingCopy] = useState(false);
  const [socialCopyError, setSocialCopyError] = useState('');

  // AI retention review state
  const [reelReview, setReelReview] = useState<{
    overallScore: number;
    hookScore: number;
    pacingScore: number;
    clarityScore: number;
    ctaScore: number;
    summary: string;
    strengths: string[];
    improvements: Array<{
      issue: string;
      fix: string;
      applyField: '' | 'hook' | 'title' | 'description';
      suggestedText: string;
    }>;
  } | null>(null);
  const [isReviewingReel, setIsReviewingReel] = useState(false);
  const [reviewError, setReviewError] = useState('');

  // Brand Template creation state
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateHandle, setNewTemplateHandle] = useState('@cadencestudio');

  // Audio mastering & Voice dubbing state
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [audioStatus, setAudioStatus] = useState('');
  const [dubLangCode, setDubLangCode] = useState('es-ES');
  const [dubVoice, setDubVoice] = useState('Kore');
  const [dubTone, setDubTone] = useState('Warm, confident creator tone');
  const [isDubbing, setIsDubbing] = useState(false);
  const [dubError, setDubError] = useState('');
  const [dubSuccess, setDubSuccess] = useState('');
  const [isRecordingSample, setIsRecordingSample] = useState(false);
  const [voiceSampleUrl, setVoiceSampleUrl] = useState('');
  const [matchedDubStyle, setMatchedDubStyle] = useState('');
  const voiceSampleBlobRef = useRef<Blob | null>(null);
  const [activeSfxPrefs, setActiveSfxPrefs] = useState<ReelSfxPrefs>(() =>
    activeReel ? readReelSfxPrefs(activeReel.id) : { ...DEFAULT_SFX_PREFS }
  );
  const activeSfxCues = useMemo(
    () =>
      activeReel
        ? buildAutoSfxCues(activeReel.captions, activeReel.durationSec, activeSfxPrefs)
        : [],
    [activeReel, activeSfxPrefs]
  );
  const updateActiveSfxPrefs = (patch: Partial<ReelSfxPrefs>) => {
    if (!activeReel) return;
    setActiveSfxPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeReelSfxPrefs(activeReel.id, next);
      return next;
    });
  };
  const [sfxModalOpen, setSfxModalOpen] = useState(false);
  const [sfxModalInitialId, setSfxModalInitialId] = useState<string>('riser_cinematic');

  // Custom uploaded SFX library (persisted locally in IndexedDB)
  const [customSfxList, setCustomSfxList] = useState<CustomSfxRecord[]>(() =>
    listCustomSfx(ownerId || 'local')
  );
  const [customSfxBlobs, setCustomSfxBlobs] = useState<Record<string, Blob>>({});
  const [isUploadingCustomSfx, setIsUploadingCustomSfx] = useState(false);
  const [customSfxTargetCat, setCustomSfxTargetCat] = useState<SfxCategory>('whoosh');
  const customSfxInputRef = useRef<HTMLInputElement | null>(null);

  // Per-reel independent audio mixer prefs
  const [activeMixerPrefs, setActiveMixerPrefs] = useState<ReelMixerPrefs>(() =>
    activeReel ? readReelMixerPrefs(activeReel.id) : { ...DEFAULT_MIXER_PREFS }
  );
  const updateActiveMixerPrefs = (patch: Partial<ReelMixerPrefs>) => {
    if (!activeReel) return;
    setActiveMixerPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeReelMixerPrefs(activeReel.id, next);
      return next;
    });
  };

  // Per-reel background music track & ducking prefs
  const [activeMusicPrefs, setActiveMusicPrefs] = useState<ReelMusicPrefs>(() =>
    activeReel ? readReelMusicPrefs(activeReel.id) : { ...DEFAULT_MUSIC_PREFS }
  );
  const updateActiveMusicPrefs = (patch: Partial<ReelMusicPrefs>) => {
    if (!activeReel) return;
    setActiveMusicPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeReelMusicPrefs(activeReel.id, next);
      return next;
    });
  };
  const [customMusicList, setCustomMusicList] = useState<CustomMusicRecord[]>(() =>
    listCustomMusic(ownerId || 'local')
  );
  const [customMusicBlobs, setCustomMusicBlobs] = useState<Record<string, Blob>>({});
  const [isUploadingCustomMusic, setIsUploadingCustomMusic] = useState(false);
  const [customMusicError, setCustomMusicError] = useState('');
  const customMusicInputRef = useRef<HTMLInputElement | null>(null);
  const [auditionTrackId, setAuditionTrackId] = useState<MusicTrackId | null>(null);
  const auditionHandleRef = useRef<MusicPlaybackHandle | null>(null);
  const stopMusicAudition = () => {
    if (auditionHandleRef.current) {
      auditionHandleRef.current.stop();
      auditionHandleRef.current = null;
    }
    setAuditionTrackId(null);
  };
  const handleToggleMusicAudition = async (trackId: MusicTrackId) => {
    if (trackId === 'none') {
      stopMusicAudition();
      return;
    }
    if (auditionTrackId === trackId) {
      stopMusicAudition();
      return;
    }
    stopMusicAudition();
    setAuditionTrackId(trackId);
    setCustomMusicError('');
    const previewVol = Math.max(0.15, Math.min(1.2, activeMixerPrefs.musicVolume));
    try {
      let handle: MusicPlaybackHandle | null = null;
      if (isCustomMusicId(trackId)) {
        const rawId = stripCustomMusicPrefix(trackId);
        const blob =
          customMusicBlobs[rawId] ?? (await getCustomMusicBlob(rawId).catch(() => null));
        if (!blob) {
          setAuditionTrackId(null);
          setCustomMusicError('Could not read uploaded music file. Please upload it again.');
          return;
        }
        handle = await startCustomMusicPlayback(blob, { volume: previewVol, loop: true });
      } else {
        handle = await startMusicPlayback(trackId, { volume: previewVol, loop: true });
      }
      if (!handle) {
        setAuditionTrackId(null);
        return;
      }
      // If user clicked stop or switched track while loading, abort cleanly
      setAuditionTrackId((curr) => {
        if (curr !== trackId) {
          handle.stop();
          return curr;
        }
        auditionHandleRef.current = handle;
        return curr;
      });
    } catch {
      setAuditionTrackId(null);
    }
  };
  const handleUploadCustomMusic = async (file: File) => {
    setIsUploadingCustomMusic(true);
    setCustomMusicError('');
    stopMusicAudition();
    try {
      const rec = await saveCustomMusicFile(ownerId || 'local', file);
      const trackId: MusicTrackId = `custom:${rec.id}`;
      setCustomMusicList((prev) => [rec, ...prev.filter((r) => r.id !== rec.id)]);
      setCustomMusicBlobs((prev) => ({ ...prev, [rec.id]: file }));
      updateActiveMusicPrefs({ trackId });
      if (activeMixerPrefs.musicVolume <= 0.01) {
        updateActiveMixerPrefs({ musicVolume: 0.45 });
      }
      notify(`Uploaded music: ${rec.name}`);
    } catch (err) {
      setCustomMusicError(
        err instanceof Error ? err.message : 'Could not upload music file.'
      );
    } finally {
      setIsUploadingCustomMusic(false);
    }
  };
  const handleDeleteCustomMusic = async (rec: CustomMusicRecord) => {
    const trackId: MusicTrackId = `custom:${rec.id}`;
    if (auditionTrackId === trackId) {
      stopMusicAudition();
    }
    try {
      await deleteCustomMusic(ownerId || 'local', rec.id);
    } catch {
      // still clear from UI state
    }
    setCustomMusicList((prev) => prev.filter((item) => item.id !== rec.id));
    setCustomMusicBlobs((prev) => {
      const next = { ...prev };
      delete next[rec.id];
      return next;
    });
    if (activeMusicPrefs.trackId === trackId) {
      updateActiveMusicPrefs({ trackId: 'none' });
    }
    notify(`Removed music: ${rec.name}`);
  };
  const activeMusicMeta = useMemo(
    () => getMusicTrackMeta(activeMusicPrefs.trackId),
    [activeMusicPrefs.trackId]
  );
  const activeCustomMusicRecord = useMemo(() => {
    if (!isCustomMusicId(activeMusicPrefs.trackId)) return null;
    const rawId = stripCustomMusicPrefix(activeMusicPrefs.trackId);
    return customMusicList.find((r) => r.id === rawId) ?? null;
  }, [activeMusicPrefs.trackId, customMusicList]);

  // Custom Brand Kits (persisted locally in localStorage)
  const [brandKits, setBrandKits] = useState<BrandKit[]>(() => readBrandKits());
  const [kitNameDraft, setKitNameDraft] = useState('');
  const [kitOutroDraft, setKitOutroDraft] = useState('');

  // Batch export queue state
  const [isBatchExporting, setIsBatchExporting] = useState(false);
  const [batchExportStatus, setBatchExportStatus] = useState('');

  // Timeline selected sound effect state
  const [selectedTimelineCueId, setSelectedTimelineCueId] = useState<string | null>(null);

  // Timeline hide & height scale (persisted locally)
  const [timelineHidden, setTimelineHidden] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('reel_creator_timeline_hidden_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [timelineHeightScale, setTimelineHeightScale] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('reel_creator_timeline_height_v1'));
      return Number.isFinite(saved) && saved >= 0.75 && saved <= 2.6 ? saved : 1;
    } catch {
      return 1;
    }
  });

  // Right-side panel height (px or 'auto', persisted locally)
  const [rightPanelHeight, setRightPanelHeight] = useState<number | 'auto'>(() => {
    try {
      const raw = window.localStorage.getItem('reel_creator_right_panel_height_v1');
      if (raw === 'auto') return 'auto';
      const n = Number(raw);
      return Number.isFinite(n) && n >= 360 && n <= 1200 ? n : 660;
    } catch {
      return 660;
    }
  });
  const rightPanelDragRef = useRef<{ y: number; height: number } | null>(null);

  const toggleTimelineHidden = () => {
    setTimelineHidden((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('reel_creator_timeline_hidden_v1', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const changeTimelineHeightScale = (nextScale: number) => {
    const clamped = Math.max(0.75, Math.min(2.6, Number(nextScale) || 1));
    setTimelineHeightScale(clamped);
    try {
      window.localStorage.setItem('reel_creator_timeline_height_v1', String(clamped));
    } catch {
      // ignore storage errors
    }
  };

  // Floating / draggable timeline state (persisted locally)
  const [timelineFloating, setTimelineFloating] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('reel_creator_timeline_floating_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [timelineFloatPos, setTimelineFloatPos] = useState<{ left: number; top: number } | null>(() => {
    try {
      const raw = window.localStorage.getItem('reel_creator_timeline_pos_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { left?: number; top?: number };
      if (typeof parsed.left === 'number' && typeof parsed.top === 'number') {
        return { left: parsed.left, top: parsed.top };
      }
      return null;
    } catch {
      return null;
    }
  });
  const timelineFloatDragRef = useRef<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    lastLeft: number;
    lastTop: number;
  } | null>(null);
  const timelineContainerRef = useRef<HTMLDivElement | null>(null);

  const toggleTimelineFloating = () => {
    const next = !timelineFloating;
    setTimelineFloating(next);
    try {
      window.localStorage.setItem('reel_creator_timeline_floating_v1', String(next));
    } catch {
      // ignore storage errors
    }
    if (next && !timelineFloatPos && typeof window !== 'undefined') {
      const panelWidth = Math.min(1240, window.innerWidth - 32);
      const left = Math.max(16, Math.round((window.innerWidth - panelWidth) / 2));
      const top = Math.max(80, window.innerHeight - 290);
      setTimelineFloatPos({ left, top });
    }
  };

  const handleTimelineFloatPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!timelineFloating) return;
    e.preventDefault();
    const rect = timelineContainerRef.current?.getBoundingClientRect();
    const origLeft = timelineFloatPos?.left ?? rect?.left ?? 16;
    const origTop = timelineFloatPos?.top ?? rect?.top ?? Math.max(80, window.innerHeight - 290);
    timelineFloatDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origLeft,
      origTop,
      lastLeft: origLeft,
      lastTop: origTop,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleTimelineFloatPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = timelineFloatDragRef.current;
    if (!drag) return;
    const rect = timelineContainerRef.current?.getBoundingClientRect();
    const w = rect?.width ?? Math.min(1240, window.innerWidth - 32);
    const maxLeft = Math.max(12, window.innerWidth - Math.min(w, window.innerWidth - 24));
    const maxTop = Math.max(70, window.innerHeight - 72);
    const nextLeft = Math.max(12, Math.min(maxLeft, drag.origLeft + (e.clientX - drag.startX)));
    const nextTop = Math.max(56, Math.min(maxTop, drag.origTop + (e.clientY - drag.startY)));
    drag.lastLeft = nextLeft;
    drag.lastTop = nextTop;
    setTimelineFloatPos({ left: Math.round(nextLeft), top: Math.round(nextTop) });
  };

  const handleTimelineFloatPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = timelineFloatDragRef.current;
    if (!drag) return;
    timelineFloatDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore release error
    }
    try {
      window.localStorage.setItem(
        'reel_creator_timeline_pos_v1',
        JSON.stringify({ left: Math.round(drag.lastLeft), top: Math.round(drag.lastTop) })
      );
    } catch {
      // ignore storage errors
    }
  };

  const changeRightPanelHeight = (nextHeight: number | 'auto') => {
    const value =
      nextHeight === 'auto'
        ? 'auto'
        : Math.max(360, Math.min(1200, Math.round(Number(nextHeight) || 660)));
    setRightPanelHeight(value);
    try {
      window.localStorage.setItem('reel_creator_right_panel_height_v1', String(value));
    } catch {
      // ignore storage errors
    }
  };

  // Keyboard shortcuts modal, play toggle signal, and Undo/Redo edit history
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [playToggleSeq, setPlayToggleSeq] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [studioTool, setStudioTool] = useState<'clips' | 'edit' | 'resize' | 'media'>('clips');
  const [selectedVideoClipId, setSelectedVideoClipId] = useState<string | null>(null);
  const [selectedAudioClipId, setSelectedAudioClipId] = useState<string | null>(null);
  const [selectedCaptionIdx, setSelectedCaptionIdx] = useState<number | null>(null);
  const [selectedResizePlatform, setSelectedResizePlatform] = useState<SocialPlatform>('facebook');
  const [selectedResizePresetId, setSelectedResizePresetId] = useState<string | null>(null);
  const [timelineSeq, setTimelineSeq] = useState<ReelTimelineSequence>({ ...DEFAULT_SEQUENCE });
  const [customWidth, setCustomWidth] = useState<number>(1080);
  const [customHeight, setCustomHeight] = useState<number>(1920);
  const [customUnit, setCustomUnit] = useState<'px' | 'in' | 'cm'>('px');
  const [lockAspect, setLockAspect] = useState<boolean>(true);
  const [customCssAspectRatio, setCustomCssAspectRatio] = useState<string | null>(null);
  const quickVideoInputRef = useRef<HTMLInputElement | null>(null);
  const quickAudioInputRef = useRef<HTMLInputElement | null>(null);
  const undoStackRef = useRef<ReelRecord[]>([]);
  const redoStackRef = useRef<ReelRecord[]>([]);
  const lastHistoryReelRef = useRef<ReelRecord | null>(null);
  const lastHistorySigRef = useRef<string>('');
  const skipNextHistoryRef = useRef<boolean>(false);
  const [historyTick, setHistoryTick] = useState(0);

  // Load and rehydrate multi-track timeline clips when switching active reel
  useEffect(() => {
    const rid = activeReelId || '';
    if (!rid) {
      setTimelineSeq({ ...DEFAULT_SEQUENCE });
      return;
    }
    const stored = readReelTimelineSequence(rid);
    setTimelineSeq(stored);
    setSelectedVideoClipId(null);
    setSelectedAudioClipId(null);
    setSelectedCaptionIdx(null);
    let cancelled = false;
    void rehydrateTimelineSequence(stored).then((hydrated) => {
      if (!cancelled) setTimelineSeq(hydrated);
    });
    return () => {
      cancelled = true;
    };
  }, [activeReelId]);

  const commitTimelineSeq = (updater: (prev: ReelTimelineSequence) => ReelTimelineSequence) => {
    setTimelineSeq((prev) => {
      const next = updater(prev);
      if (activeReelId) writeReelTimelineSequence(activeReelId, next);
      return next;
    });
  };

  const mainReelOffsetSec = Math.max(0, Number(timelineSeq.mainReelOffsetSec || 0));

  const getMainReelEndSec = (seq: ReelTimelineSequence = timelineSeq) =>
    Math.max(0, Number(seq.mainReelOffsetSec || 0)) + Math.max(1, activeReel?.durationSec || 30);

  const getNextVideoAppendSec = (seq: ReelTimelineSequence = timelineSeq) => {
    const mainEnd = getMainReelEndSec(seq);
    const vEnd = seq.videoClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    return Number(Math.max(mainEnd, vEnd).toFixed(2));
  };

  const getNextAudioAppendSec = (seq: ReelTimelineSequence = timelineSeq) => {
    const mainEnd = getMainReelEndSec(seq);
    const aEnd = seq.audioClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    return Number(Math.max(mainEnd, aEnd).toFixed(2));
  };

  const handleUpdateMainReelOffset = (nextOffsetSec: number) => {
    const clamped = Math.max(0, Number(nextOffsetSec.toFixed(2)));
    commitTimelineSeq((prev) => ({ ...prev, mainReelOffsetSec: clamped }));
  };

  const handleUpdateMainReelDuration = (nextDurSec: number) => {
    if (!activeReel) return;
    const clamped = Math.max(1, Math.min(600, Number(nextDurSec.toFixed(2))));
    const baseStart = Math.max(0, activeReel.startSec || 0);
    void onUpdateReel({
      ...activeReel,
      durationSec: clamped,
      endSec: Number((baseStart + clamped).toFixed(2)),
    });
  };

  const hiddenTracks = timelineSeq.hiddenTracks ?? {};
  const showV1Track = !hiddenTracks.v1;
  const showV2Track = !hiddenTracks.v2;
  const showA1Track = !hiddenTracks.a1;

  const handleToggleTrackVisible = (track: 'v1' | 'v2' | 'a1') => {
    commitTimelineSeq((prev) => ({
      ...prev,
      hiddenTracks: {
        ...(prev.hiddenTracks ?? {}),
        [track]: !(prev.hiddenTracks?.[track]),
      },
    }));
  };

  const handleUpdateBrollClip = (clipId: string, patch: Partial<BrollClip>) => {
    updateBrollList(
      activeBrollClips.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
    );
  };

  const handleDeleteBrollClip = (clipId: string) => {
    updateBrollList(activeBrollClips.filter((c) => c.id !== clipId));
  };

  const handleAddTimelineMediaFiles = async (files: FileList | File[], atSec?: number) => {
    const list = Array.from(files);
    if (list.length === 0 || !activeReelId) return;
    let videoCursorSec =
      atSec !== undefined ? Math.max(0, Number(atSec.toFixed(2))) : getNextVideoAppendSec();
    let audioCursorSec =
      atSec !== undefined ? Math.max(0, Number(atSec.toFixed(2))) : getNextAudioAppendSec();
    const addedVideo: TimelineVideoClip[] = [];
    const addedAudio: TimelineAudioClip[] = [];

    for (const file of list) {
      const cleanLabel = file.name.replace(/\.[^.]+$/, '').slice(0, 42) || file.name;
      if (isAudioFile(file)) {
        const dur = await probeMediaDuration(file, 'audio');
        const id = `aclip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await saveTimelineBlob(id, file);
        const url = URL.createObjectURL(file);
        const clipDur = Math.min(300, Math.max(0.5, dur));
        addedAudio.push({
          id,
          label: cleanLabel,
          url,
          startSec: audioCursorSec,
          durationSec: clipDur,
          trimInSec: 0,
          volume: 0.9,
          muted: false,
          hasBlob: true,
          fileName: file.name,
          mimeType: file.type,
        });
        audioCursorSec = Number((audioCursorSec + clipDur).toFixed(2));
      } else if (isVideoFile(file)) {
        const dur = await probeMediaDuration(file, 'video');
        const id = `vclip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await saveTimelineBlob(id, file);
        const url = URL.createObjectURL(file);
        const clipDur = Math.min(120, Math.max(0.5, dur));
        addedVideo.push({
          id,
          kind: 'video',
          label: cleanLabel,
          url,
          color: '#0F172A',
          startSec: videoCursorSec,
          durationSec: clipDur,
          trimInSec: 0,
          speed: 1,
          volume: 1,
          muted: false,
          opacity: 1,
          hasBlob: true,
          fileName: file.name,
          mimeType: file.type,
        });
        videoCursorSec = Number((videoCursorSec + clipDur).toFixed(2));
      } else if (isImageFile(file)) {
        const id = `vclip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await saveTimelineBlob(id, file);
        const url = URL.createObjectURL(file);
        addedVideo.push({
          id,
          kind: 'image',
          label: cleanLabel,
          url,
          color: '#0F172A',
          startSec: videoCursorSec,
          durationSec: 4,
          trimInSec: 0,
          speed: 1,
          volume: 1,
          opacity: 1,
          hasBlob: true,
          fileName: file.name,
          mimeType: file.type,
        });
        videoCursorSec = Number((videoCursorSec + 4).toFixed(2));
      }
    }

    if (addedVideo.length > 0 || addedAudio.length > 0) {
      commitTimelineSeq((prev) => ({
        ...prev,
        videoClips: [...prev.videoClips, ...addedVideo].sort((a, b) => a.startSec - b.startSec),
        audioClips: [...prev.audioClips, ...addedAudio].sort((a, b) => a.startSec - b.startSec),
      }));
      if (addedVideo[0]) {
        setSelectedVideoClipId(addedVideo[0].id);
        setSeekSec(addedVideo[0].startSec);
      } else if (addedAudio[0]) {
        setSelectedAudioClipId(addedAudio[0].id);
        setSeekSec(addedAudio[0].startSec);
      }
      notify(
        `Added ${addedVideo.length + addedAudio.length} file${addedVideo.length + addedAudio.length === 1 ? '' : 's'} next to main reel`
      );
    }
  };

  const handleAddBlankScene = (atSec?: number) => {
    const start =
      atSec !== undefined ? Math.max(0, Number(atSec.toFixed(2))) : getNextVideoAppendSec();
    const scene = createBlankSceneClip(
      start,
      4,
      timelineSeq.backgroundColor || '#1E293B',
      `Scene ${timelineSeq.videoClips.length + 1}`
    );
    commitTimelineSeq((prev) => ({
      ...prev,
      videoClips: [...prev.videoClips, scene].sort((a, b) => a.startSec - b.startSec),
    }));
    setSelectedVideoClipId(scene.id);
    setSelectedAudioClipId(null);
    setSelectedTimelineCueId(null);
    setSeekSec(scene.startSec);
    notify('Added blank scene next to main reel');
  };

  const handleUpdateVideoClip = (clipId: string, patch: Partial<TimelineVideoClip>) => {
    commitTimelineSeq((prev) => ({
      ...prev,
      videoClips: prev.videoClips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
    }));
  };

  const handleDeleteVideoClip = (clipId: string) => {
    void deleteTimelineBlob(clipId);
    commitTimelineSeq((prev) => ({
      ...prev,
      videoClips: prev.videoClips.filter((c) => c.id !== clipId),
    }));
    if (selectedVideoClipId === clipId) setSelectedVideoClipId(null);
  };

  const handleDuplicateVideoClip = (clipId: string) => {
    const src = timelineSeq.videoClips.find((c) => c.id === clipId);
    if (!src) return;
    const dup: TimelineVideoClip = {
      ...src,
      id: `vclip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label: `${src.label} copy`.slice(0, 48),
      startSec: Number((src.startSec + src.durationSec).toFixed(2)),
    };
    commitTimelineSeq((prev) => ({
      ...prev,
      videoClips: [...prev.videoClips, dup].sort((a, b) => a.startSec - b.startSec),
    }));
    setSelectedVideoClipId(dup.id);
  };

  const handleReorderVideoClip = (clipId: string, direction: -1 | 1) => {
    commitTimelineSeq((prev) => {
      const sorted = [...prev.videoClips].sort((a, b) => a.startSec - b.startSec);
      const idx = sorted.findIndex((c) => c.id === clipId);
      const targetIdx = idx + direction;
      if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return prev;
      const tmpStart = sorted[idx].startSec;
      sorted[idx] = { ...sorted[idx], startSec: sorted[targetIdx].startSec };
      sorted[targetIdx] = { ...sorted[targetIdx], startSec: tmpStart };
      return {
        ...prev,
        videoClips: sorted.sort((a, b) => a.startSec - b.startSec),
      };
    });
  };

  const handleUpdateAudioClip = (clipId: string, patch: Partial<TimelineAudioClip>) => {
    commitTimelineSeq((prev) => ({
      ...prev,
      audioClips: prev.audioClips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
    }));
  };

  const handleDeleteAudioClip = (clipId: string) => {
    void deleteTimelineBlob(clipId);
    commitTimelineSeq((prev) => ({
      ...prev,
      audioClips: prev.audioClips.filter((c) => c.id !== clipId),
    }));
    if (selectedAudioClipId === clipId) setSelectedAudioClipId(null);
  };

  const handleSplitAtPlayhead = () => {
    const t = currentPlaySec;
    if (selectedVideoClipId) {
      const target = timelineSeq.videoClips.find((c) => c.id === selectedVideoClipId);
      if (target && t > target.startSec + 0.3 && t < target.startSec + target.durationSec - 0.3) {
        const firstDur = Number((t - target.startSec).toFixed(2));
        const secondDur = Number((target.durationSec - firstDur).toFixed(2));
        const second: TimelineVideoClip = {
          ...target,
          id: `vclip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          label: `${target.label} (2)`.slice(0, 48),
          startSec: Number(t.toFixed(2)),
          durationSec: secondDur,
          trimInSec: Number(((target.trimInSec || 0) + firstDur * (target.speed || 1)).toFixed(2)),
        };
        commitTimelineSeq((prev) => ({
          ...prev,
          videoClips: [
            ...prev.videoClips.map((c) => (c.id === target.id ? { ...c, durationSec: firstDur } : c)),
            second,
          ].sort((a, b) => a.startSec - b.startSec),
        }));
        setSelectedVideoClipId(second.id);
        notify('Split video clip at playhead');
        return;
      }
    }
    if (selectedAudioClipId) {
      const target = timelineSeq.audioClips.find((c) => c.id === selectedAudioClipId);
      if (target && t > target.startSec + 0.3 && t < target.startSec + target.durationSec - 0.3) {
        const firstDur = Number((t - target.startSec).toFixed(2));
        const secondDur = Number((target.durationSec - firstDur).toFixed(2));
        const second: TimelineAudioClip = {
          ...target,
          id: `aclip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          label: `${target.label} (2)`.slice(0, 48),
          startSec: Number(t.toFixed(2)),
          durationSec: secondDur,
          trimInSec: Number(((target.trimInSec || 0) + firstDur).toFixed(2)),
        };
        commitTimelineSeq((prev) => ({
          ...prev,
          audioClips: [
            ...prev.audioClips.map((c) => (c.id === target.id ? { ...c, durationSec: firstDur } : c)),
            second,
          ].sort((a, b) => a.startSec - b.startSec),
        }));
        setSelectedAudioClipId(second.id);
        notify('Split audio clip at playhead');
      }
    }
  };

  const handleSetCanvasBackgroundColor = (hex: string) => {
    commitTimelineSeq((prev) => ({ ...prev, backgroundColor: hex }));
  };

  const [importModalOffset, setImportModalOffset] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const importModalRef = useRef<HTMLElement | null>(null);
  const importModalDragRef = useRef<{
    startX: number;
    startY: number;
    origDx: number;
    origDy: number;
  } | null>(null);

  useEffect(() => {
    if (!sourceOpen) return;
    setImportModalOffset({ dx: 0, dy: 0 });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSourceOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sourceOpen]);

  const handleImportModalDragDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    e.preventDefault();
    importModalDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origDx: importModalOffset.dx,
      origDy: importModalOffset.dy,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleImportModalDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = importModalDragRef.current;
    if (!drag) return;
    const rect = importModalRef.current?.getBoundingClientRect();
    const halfW = (rect?.width ?? 900) / 2;
    const halfH = (rect?.height ?? 560) / 2;
    const maxDx = Math.max(80, window.innerWidth / 2 - Math.min(halfW - 60, window.innerWidth / 2 - 40));
    const maxDy = Math.max(40, window.innerHeight / 2 - Math.min(halfH, window.innerHeight / 2 - 16));
    const minDy = -Math.max(0, window.innerHeight / 2 - Math.min(halfH, window.innerHeight / 2 - 16));
    const nextDx = Math.max(-maxDx, Math.min(maxDx, drag.origDx + (e.clientX - drag.startX)));
    const nextDy = Math.max(minDy, Math.min(maxDy, drag.origDy + (e.clientY - drag.startY)));
    setImportModalOffset({ dx: Math.round(nextDx), dy: Math.round(nextDy) });
  };

  const handleImportModalDragUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!importModalDragRef.current) return;
    importModalDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore release errors
    }
  };

  const handleApplyCustomCanvasSize = () => {
    const w = Math.max(100, Math.min(4096, Number(customWidth) || 1080));
    const h = Math.max(100, Math.min(4096, Number(customHeight) || 1920));
    setCustomCssAspectRatio(`${w} / ${h}`);
    const ratio = w / h;
    if (Math.abs(ratio - 9 / 16) < 0.08) handleStyleChange({ aspectRatio: '9:16' });
    else if (Math.abs(ratio - 4 / 5) < 0.08) handleStyleChange({ aspectRatio: '4:5' });
    else if (Math.abs(ratio - 1) < 0.08) handleStyleChange({ aspectRatio: '1:1' });
    else if (Math.abs(ratio - 16 / 9) < 0.12) handleStyleChange({ aspectRatio: '16:9' });
    notify(`Canvas resized to ${w} × ${h} ${customUnit}`);
  };

  const getReelHistorySig = (reel: ReelRecord): string =>
    JSON.stringify({
      title: reel.title,
      startSec: reel.startSec,
      endSec: reel.endSec,
      durationSec: reel.durationSec,
      captions: reel.captions,
      captionStyle: reel.captionStyle,
      platforms: reel.platforms,
      description: reel.description,
    });

  useEffect(() => {
    if (!activeReel) {
      lastHistoryReelRef.current = null;
      lastHistorySigRef.current = '';
      undoStackRef.current = [];
      redoStackRef.current = [];
      return;
    }
    const sig = getReelHistorySig(activeReel);
    if (!lastHistoryReelRef.current || lastHistoryReelRef.current.id !== activeReel.id) {
      lastHistoryReelRef.current = activeReel;
      lastHistorySigRef.current = sig;
      undoStackRef.current = [];
      redoStackRef.current = [];
      setHistoryTick((t) => t + 1);
      return;
    }
    if (sig === lastHistorySigRef.current) return;
    if (skipNextHistoryRef.current) {
      skipNextHistoryRef.current = false;
    } else {
      undoStackRef.current = [...undoStackRef.current.slice(-29), lastHistoryReelRef.current];
      redoStackRef.current = [];
      setHistoryTick((t) => t + 1);
    }
    lastHistoryReelRef.current = activeReel;
    lastHistorySigRef.current = sig;
  }, [activeReel]);

  const handleUndoEdit = () => {
    if (!activeReel || undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current.slice(-29), activeReel];
    skipNextHistoryRef.current = true;
    setHistoryTick((t) => t + 1);
    void onUpdateReel(prev);
    notify('Undid last edit');
  };

  const handleRedoEdit = () => {
    if (!activeReel || redoStackRef.current.length === 0) return;
    const next = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current.slice(-29), activeReel];
    skipNextHistoryRef.current = true;
    setHistoryTick((t) => t + 1);
    void onUpdateReel(next);
    notify('Redid edit');
  };

  const hotkeyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => hotkeyHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Automated B-roll Finder & Free Stock Browser state
  const [brollOpen, setBrollOpen] = useState(false);
  const [brollPreference, setBrollPreference] = useState<BrollPreference>('mix');
  const [activeBrollClips, setActiveBrollClips] = useState<BrollClip[]>(() =>
    activeReel ? readReelBroll(activeReel.id) : []
  );
  const [brollLibrary, setBrollLibrary] = useState<BrollCandidate[]>([]);
  const [brollSearchQuery, setBrollSearchQuery] = useState('');
  const [brollLibraryFilter, setBrollLibraryFilter] = useState<'all' | 'video' | 'image' | 'vector'>('all');
  const [brollProvider, setBrollProvider] = useState('');
  const [isSearchingStock, setIsSearchingStock] = useState(false);
  const [isFindingBroll, setIsFindingBroll] = useState(false);
  const [brollError, setBrollError] = useState('');
  const [brollNotice, setBrollNotice] = useState('');
  const brollUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [brollUploadTargetId, setBrollUploadTargetId] = useState<string | null>(null);

  const timelineSfxOptions = useMemo<TimelineSfxOption[]>(() => {
    const builtIns: TimelineSfxOption[] = SFX_LIBRARY.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      isCustom: false,
      durationLabel: `${s.durationSec.toFixed(1)}s`,
    }));
    const customs: TimelineSfxOption[] = customSfxList.map((rec) => ({
      id: `custom:${rec.id}`,
      name: rec.name,
      category: 'custom',
      isCustom: true,
      durationLabel: rec.durationSec ? `${rec.durationSec.toFixed(1)}s` : 'custom',
    }));
    return [...builtIns, ...customs];
  }, [customSfxList]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (msg: string) => {
    setSaveMessage(msg);
    window.setTimeout(() => setSaveMessage(''), 2600);
  };

  // Hydrate custom uploaded SFX records and blobs from IndexedDB
  useEffect(() => {
    const safeOwner = ownerId || 'local';
    const records = listCustomSfx(safeOwner);
    setCustomSfxList(records);
    let cancelled = false;
    void (async () => {
      const loaded: Record<string, Blob> = {};
      for (const rec of records) {
        try {
          const blob = await getCustomSfxBlob(rec.id);
          if (blob && !cancelled) loaded[rec.id] = blob;
        } catch {
          // ignore unreadable blob
        }
      }
      if (!cancelled) setCustomSfxBlobs(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [ownerId]);

  // Hydrate custom uploaded background music records and blobs from IndexedDB
  useEffect(() => {
    const safeOwner = ownerId || 'local';
    const records = listCustomMusic(safeOwner);
    setCustomMusicList(records);
    let cancelled = false;
    void (async () => {
      const loaded: Record<string, Blob> = {};
      for (const rec of records) {
        try {
          const blob = await getCustomMusicBlob(rec.id);
          if (blob && !cancelled) loaded[rec.id] = blob;
        } catch {
          // ignore unreadable blob
        }
      }
      if (!cancelled) setCustomMusicBlobs(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [ownerId]);

  useEffect(() => {
    setHookOptions([]);
    setHookError('');
    setSocialCopyResult(null);
    setSocialCopyError('');
    setReelReview(null);
    setReviewError('');
    setActiveSfxPrefs(activeReel ? readReelSfxPrefs(activeReel.id) : { ...DEFAULT_SFX_PREFS });
    setActiveMixerPrefs(activeReel ? readReelMixerPrefs(activeReel.id) : { ...DEFAULT_MIXER_PREFS });
    setActiveMusicPrefs(activeReel ? readReelMusicPrefs(activeReel.id) : { ...DEFAULT_MUSIC_PREFS });
    stopMusicAudition();
    setActiveBrollClips(activeReel ? readReelBroll(activeReel.id) : []);
    setSelectedTimelineCueId(null);
    setBrollError('');
    setBrollNotice('');
  }, [activeReel?.id]);

  // Keep live audition volume synced and stop audition when preview starts or tab changes or unmounts
  useEffect(() => {
    if (auditionHandleRef.current) {
      auditionHandleRef.current.setVolume(
        Math.max(0.05, Math.min(1.5, activeMixerPrefs.musicVolume)),
        120
      );
    }
  }, [activeMixerPrefs.musicVolume]);

  useEffect(() => {
    if (previewPlaying || rightTab !== 'audio') {
      stopMusicAudition();
    }
  }, [previewPlaying, rightTab]);

  useEffect(() => {
    return () => {
      if (auditionHandleRef.current) {
        auditionHandleRef.current.stop();
        auditionHandleRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setActiveDurationDraft(activeReel ? String(Math.round(activeReel.durationSec || 30)) : '');
    setActiveStartDraft(activeReel ? formatTimecode(activeReel.startSec || 0) : '00:00');
  }, [activeReel?.id, activeReel?.startSec, activeReel?.durationSec]);

  const handleUploadCustomSfx = async (file: File, category: SfxCategory) => {
    setIsUploadingCustomSfx(true);
    try {
      const rec = await saveCustomSfxFile(ownerId || 'local', file, category);
      const fullId = `custom:${rec.id}`;
      setCustomSfxList((prev) => [rec, ...prev.filter((r) => r.id !== rec.id)]);
      setCustomSfxBlobs((prev) => ({ ...prev, [rec.id]: file }));
      if (activeReel) {
        if (category === 'riser') {
          updateActiveSfxPrefs({ enabled: true, riserEnabled: true, riserId: fullId });
        } else if (category === 'whoosh') {
          updateActiveSfxPrefs({ enabled: true, whooshEnabled: true, whooshId: fullId });
        } else {
          updateActiveSfxPrefs({ enabled: true, popEnabled: true, popId: fullId });
        }
      }
      notify(`Saved "${rec.name}" to your ${category} SFX slot`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not upload sound effect.');
    } finally {
      setIsUploadingCustomSfx(false);
    }
  };

  const handleDeleteCustomSfx = async (id: string) => {
    const fullId = `custom:${id}`;
    try {
      await deleteCustomSfx(ownerId || 'local', id);
    } catch {
      // still update local UI state
    }
    setCustomSfxList((prev) => prev.filter((r) => r.id !== id));
    setCustomSfxBlobs((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (activeReel) {
      const patch: Partial<ReelSfxPrefs> = {};
      if (activeSfxPrefs.riserId === fullId) patch.riserId = 'riser_cinematic';
      if (activeSfxPrefs.whooshId === fullId) patch.whooshId = 'whoosh_soft';
      if (activeSfxPrefs.popId === fullId) patch.popId = 'pop_crisp';
      if (Object.keys(patch).length > 0) updateActiveSfxPrefs(patch);
    }
    notify('Removed custom sound effect');
  };

  const auditionCueNow = (cue: SfxCue) => {
    const vol = Math.max(0.05, Math.min(1.5, activeMixerPrefs.sfxVolume));
    if (isCustomSfxId(cue.sfxId)) {
      const rawId = cue.sfxId.replace(/^custom:/, '');
      const blob = customSfxBlobs[rawId];
      if (blob) void playCustomSfxBlob(rawId, blob, { volume: vol });
      return;
    }
    playSfxPreview(cue.sfxId as SfxId, vol);
  };

  const nudgeSfxCue = (cueId: string, deltaSec: number) => {
    if (!activeReel) return;
    const prevOverrides = { ...(activeSfxPrefs.cueOverrides ?? {}) };
    const existing = prevOverrides[cueId] ?? {};
    const nextOffset = Number(((existing.offsetSec ?? 0) + deltaSec).toFixed(2));
    prevOverrides[cueId] = { ...existing, offsetSec: Math.max(-10, Math.min(10, nextOffset)) };
    updateActiveSfxPrefs({ cueOverrides: prevOverrides });
  };

  const toggleMuteSfxCue = (cueId: string) => {
    if (!activeReel) return;
    const prevOverrides = { ...(activeSfxPrefs.cueOverrides ?? {}) };
    const existing = prevOverrides[cueId] ?? {};
    prevOverrides[cueId] = { ...existing, muted: !existing.muted };
    updateActiveSfxPrefs({ cueOverrides: prevOverrides });
  };

  const deleteSfxCue = (cueId: string) => {
    if (!activeReel) return;
    const prevOverrides = { ...(activeSfxPrefs.cueOverrides ?? {}) };
    prevOverrides[cueId] = { ...(prevOverrides[cueId] ?? {}), deleted: true };
    updateActiveSfxPrefs({ cueOverrides: prevOverrides });
    setSelectedTimelineCueId((prev) => (prev === cueId ? null : prev));
    notify('Removed sound effect from timeline');
  };

  const changeSfxCueEffect = (cueId: string, nextSfxId: string) => {
    if (!activeReel) return;
    const prevOverrides = { ...(activeSfxPrefs.cueOverrides ?? {}) };
    prevOverrides[cueId] = { ...(prevOverrides[cueId] ?? {}), sfxId: nextSfxId, muted: false };
    updateActiveSfxPrefs({ cueOverrides: prevOverrides });
    const vol = Math.max(0.05, Math.min(1.5, activeMixerPrefs.sfxVolume));
    if (isCustomSfxId(nextSfxId)) {
      const rawId = nextSfxId.replace(/^custom:/, '');
      const blob = customSfxBlobs[rawId];
      if (blob) void playCustomSfxBlob(rawId, blob, { volume: vol });
    } else {
      playSfxPreview(nextSfxId as SfxId, vol);
    }
    notify('Updated sound effect');
  };

  const handleToggleAllSfx = () => {
    if (!activeReel) return;
    if (activeSfxPrefs.enabled) {
      updateActiveSfxPrefs({ enabled: false });
      setSelectedTimelineCueId(null);
      notify('Disabled all audio SFX sounds');
    } else {
      const prevOverrides = { ...(activeSfxPrefs.cueOverrides ?? {}) };
      for (const [id, ov] of Object.entries(prevOverrides)) {
        if (ov && ov.muted) {
          prevOverrides[id] = { ...ov, muted: false };
        }
      }
      updateActiveSfxPrefs({
        enabled: true,
        riserEnabled: true,
        whooshEnabled: true,
        popEnabled: true,
        cueOverrides: prevOverrides,
      });
      notify('Enabled all audio SFX sounds');
    }
  };

  const updateBrollList = (nextClips: BrollClip[]) => {
    if (!activeReel) return;
    setActiveBrollClips(nextClips);
    writeReelBroll(activeReel.id, nextClips);
  };

  const deriveStockSeedQuery = () => {
    const captionWord = activeReel?.captions?.find((c) => c.emphasisWord?.trim())?.emphasisWord?.trim();
    if (captionWord && captionWord.length >= 3) return captionWord;
    const titleWords = String(activeReel?.title || '')
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !/^(with|from|this|that|your|about|into|video|reel|clip|part)$/i.test(w));
    return titleWords.slice(0, 2).join(' ') || 'workspace';
  };

  const handleSearchFreeStock = async (
    overrideQuery?: string,
    overrideType?: 'all' | 'photo' | 'video' | 'vector'
  ) => {
    const q = (overrideQuery ?? brollSearchQuery).trim() || deriveStockSeedQuery();
    setBrollSearchQuery(q);
    const typeFilter = overrideType ?? (brollLibraryFilter === 'image' ? 'photo' : brollLibraryFilter);
    setIsSearchingStock(true);
    setBrollError('');
    try {
      const res = await fetch('/api/broll/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, mediaType: typeFilter }),
      });
      const data = (await res.json()) as {
        items?: BrollCandidate[];
        provider?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not search free stock media.');
      const items = Array.isArray(data.items) ? data.items : [];
      setBrollLibrary(items);
      if (data.provider) setBrollProvider(data.provider);
      setBrollNotice(
        items.length > 0
          ? `Found ${items.length} free stock item${items.length === 1 ? '' : 's'} for "${q}". Click any item to add it next to the main reel.`
          : `No free stock matches for "${q}". Try a simpler keyword.`
      );
    } catch (err) {
      setBrollError(err instanceof Error ? err.message : 'Stock search failed.');
    } finally {
      setIsSearchingStock(false);
    }
  };

  const handleInsertBrollCandidate = (item: BrollCandidate) => {
    if (!activeReel) return;
    const mainEnd = getMainReelEndSec();
    const lastBrollEnd = activeBrollClips.reduce((m, c) => Math.max(m, c.endSec || 0), 0);
    const lastVideoEnd = timelineSeq.videoClips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), 0);
    const startSec = Number(Math.max(mainEnd, lastBrollEnd, lastVideoEnd).toFixed(2));
    const endSec = Number((startSec + 3).toFixed(2));
    const clip: BrollClip = {
      id: `broll_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      keyword: (item.keyword || item.title || 'B-roll').slice(0, 32),
      query: item.keyword || brollSearchQuery || item.title,
      captionText: item.title,
      reason: `Inserted from ${item.source}`,
      startSec,
      endSec,
      mediaType: item.mediaType,
      url: item.url,
      thumbnailUrl: item.thumbnailUrl || item.url,
      title: item.title,
      source: item.source,
      enabled: true,
      alternates: brollLibrary.filter((c) => c.url !== item.url && c.mediaType === item.mediaType).slice(0, 4),
    };
    updateBrollList([...activeBrollClips, clip]);
    setSeekSec(startSec);
    setBrollNotice(`Added ${item.mediaType === 'vector' ? 'vector' : item.mediaType} "${clip.keyword}" next to main reel at ${formatTimecode(startSec)}.`);
    notify(`Added ${item.mediaType} next to main reel at ${formatTimecode(startSec)}`);
  };

  const handleFindBroll = async () => {
    if (!activeReel) return;
    if (!activeReel.captions || activeReel.captions.length === 0) {
      setBrollError('Add captions first for AI highlight matching, or use the free stock search bar below.');
      return;
    }
    setIsFindingBroll(true);
    setBrollError('');
    setBrollNotice('');
    try {
      const res = await fetch('/api/ai/find-broll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeReel.title,
          captions: activeReel.captions,
          durationSec: activeReel.durationSec || 30,
          mediaPreference: brollPreference,
        }),
      });
      const data = (await res.json()) as {
        clips?: BrollClip[];
        library?: BrollCandidate[];
        provider?: string;
        error?: string;
      };
      if (!res.ok || (!Array.isArray(data.clips) && !Array.isArray(data.library))) {
        throw new Error(data.error || 'No matching stock B-roll found.');
      }
      if (Array.isArray(data.clips) && data.clips.length > 0) {
        updateBrollList(data.clips);
        setSeekSec(data.clips[0].startSec);
      }
      if (Array.isArray(data.library) && data.library.length > 0) {
        setBrollLibrary(data.library);
      }
      if (data.provider) setBrollProvider(data.provider);
      const countClips = Array.isArray(data.clips) ? data.clips.length : 0;
      const countLib = Array.isArray(data.library) ? data.library.length : 0;
      setBrollNotice(
        `Added ${countClips} cutaway${countClips === 1 ? '' : 's'} and loaded ${countLib} free stock images, vectors, and videos from ${data.provider || 'stock library'}.`
      );
    } catch (err) {
      setBrollError(err instanceof Error ? err.message : 'B-roll search failed.');
    } finally {
      setIsFindingBroll(false);
    }
  };

  const handleSwapBrollAlternate = (clipId: string) => {
    const next = activeBrollClips.map((clip) => {
      if (clip.id !== clipId || !clip.alternates || clip.alternates.length === 0) return clip;
      const [firstAlt, ...restAlts] = clip.alternates;
      return {
        ...clip,
        mediaType: firstAlt.mediaType,
        url: firstAlt.url,
        thumbnailUrl: firstAlt.thumbnailUrl || firstAlt.url,
        title: firstAlt.title,
        source: firstAlt.source,
        alternates: [
          ...restAlts,
          {
            mediaType: clip.mediaType,
            url: clip.url,
            thumbnailUrl: clip.thumbnailUrl,
            title: clip.title,
            source: clip.source,
          },
        ],
      };
    });
    updateBrollList(next);
    notify('Swapped B-roll clip');
  };

  const handleUploadCustomBroll = (file: File, clipId: string) => {
    const isVideo = file.type.startsWith('video/');
    const isVector = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    const url = URL.createObjectURL(file);
    const nextMediaType: BrollClip['mediaType'] = isVideo ? 'video' : isVector ? 'vector' : 'image';
    const next = activeBrollClips.map((clip) =>
      clip.id === clipId
        ? {
            ...clip,
            mediaType: nextMediaType,
            url,
            thumbnailUrl: isVideo ? clip.thumbnailUrl : url,
            title: file.name,
            source: 'Custom upload',
            enabled: true,
          }
        : clip
    );
    updateBrollList(next);
    notify(`Replaced B-roll with ${file.name}`);
  };

  const resetSfxCueOverrides = () => {
    if (!activeReel) return;
    updateActiveSfxPrefs({ cueOverrides: {} });
    setSelectedTimelineCueId(null);
    notify('Reset SFX cues to auto-sync');
  };

  const handleSaveBrandKit = () => {
    if (!activeReel || !kitNameDraft.trim()) return;
    const s = activeReel.captionStyle;
    const next = saveBrandKit({
      name: kitNameDraft.trim().slice(0, 48),
      fontFamily: s.fontFamily,
      textColor: s.textColor,
      accentColor: s.accentColor,
      preset: s.preset,
      alignment: s.alignment,
      placement: s.placement,
      animation: s.animation || 'pop',
      brandWatermark: s.brandWatermark || '',
      outroText: kitOutroDraft.trim().slice(0, 120),
    });
    setBrandKits(next);
    setKitNameDraft('');
    setKitOutroDraft('');
    notify('Saved Brand Kit');
  };

  const handleApplyBrandKit = (kit: BrandKit) => {
    if (!activeReel) return;
    const verticalOffset =
      kit.placement === 'top' ? 18 : kit.placement === 'center' ? 50 : 76;
    const nextStyle = {
      ...activeReel.captionStyle,
      fontFamily: kit.fontFamily,
      textColor: kit.textColor,
      accentColor: kit.accentColor,
      preset: kit.preset,
      alignment: kit.alignment,
      placement: kit.placement,
      verticalOffset,
      animation: kit.animation,
      brandWatermark: kit.brandWatermark,
    };
    let nextCaptions = activeReel.captions;
    const trimmedOutro = (kit.outroText || '').trim();
    if (trimmedOutro) {
      const dur = Math.max(5, activeReel.durationSec || 30);
      const lastCap = nextCaptions[nextCaptions.length - 1];
      if (!lastCap || lastCap.text.trim().toLowerCase() !== trimmedOutro.toLowerCase()) {
        const outroStart = Number(Math.max(0, dur - 2.5).toFixed(1));
        nextCaptions = [
          ...nextCaptions.slice(0, 39),
          {
            startSec: outroStart,
            endSec: dur,
            text: trimmedOutro,
            emphasisWord: trimmedOutro.split(/\s+/)[0] || '',
          },
        ];
      }
    }
    void onUpdateReel({
      ...activeReel,
      captionStyle: nextStyle,
      captions: nextCaptions,
    });
    notify(`Applied "${kit.name}" brand kit`);
  };

  const handleBatchGenerateFromChapters = async () => {
    if (autoChapters.length === 0) {
      notify('Generate chapters first before creating reels.');
      return;
    }
    const baseTs = Date.now();
    const projectId = `proj_chapters_${baseTs}`;
    const thumbPool = [
      sourceThumbnailUrl,
      activeReel?.thumbnailUrl,
      STUDIO_MEDIA.founderReel,
      STUDIO_MEDIA.workshopReel,
      STUDIO_MEDIA.deskReel,
      STUDIO_MEDIA.keynoteReel,
    ].filter((u): u is string => Boolean(u));

    const projectRecord: LongVideoProject = {
      id: projectId,
      ownerId,
      title: activeChapterSource.title || 'Chaptered video',
      sourceType: uploadedVideoUrl ? 'upload' : 'transcript',
      durationSec: Math.max(10, activeChapterSource.durationSec || 600),
      transcript: activeChapterSource.transcript.slice(0, 14000),
      thumbnailUrl: thumbPool[0] || STUDIO_MEDIA.longVideoThumb,
      reelCount: autoChapters.length,
      localVideoUrl: uploadedVideoUrl || undefined,
      sourceIsAudio: uploadedSourceIsAudio || undefined,
    };

    const [yearStr, monthStr] = activeMonthKey.split('-');
    const maxDay = new Date(Number(yearStr), Number(monthStr), 0).getDate();

    const batchReels: ReelRecord[] = autoChapters.slice(0, 12).map((ch, idx) => {
      const start = Math.max(0, Math.round(ch.startSec || 0));
      const rawDur = Math.round((ch.endSec || start + 30) - start);
      const dur = Math.max(10, Math.min(90, rawDur));
      const end = start + dur;
      const day = String(clampNumber(2 + ((idx * 2) % Math.max(1, maxDay - 2)), 1, maxDay)).padStart(2, '0');
      const hookText = ch.hookIdea?.trim() || ch.title;
      const summaryText = ch.summary?.trim() || hookText;
      const baseStyle = activeReel?.captionStyle
        ? { ...activeReel.captionStyle }
        : {
            fontFamily: '"Bebas Neue", sans-serif',
            fontSize: 32,
            placement: 'bottom' as CaptionPlacement,
            verticalOffset: 76,
            alignment: 'center' as CaptionAlignment,
            preset: 'highlight_active' as CaptionPreset,
            textColor: '#FFFFFF',
            accentColor: '#3B82F6',
            animation: 'pop' as CaptionAnimation,
            aspectRatio: '9:16' as const,
            fitMode: 'contain_blur' as VideoFitMode,
            focalX: 50,
            focalY: 45,
            videoScale: 100,
            brandWatermark: '',
            audioPreset: 'studio_voice' as AudioPreset,
          };

      return {
        id: `reel_ch_${baseTs}_${idx}`,
        ownerId,
        projectId,
        title: ch.title.slice(0, 140),
        hook: hookText.slice(0, 240),
        description: summaryText.slice(0, 1000),
        startSec: start,
        endSec: end,
        durationSec: dur,
        thumbnailUrl: thumbPool[idx % thumbPool.length] || STUDIO_MEDIA.founderReel,
        status: 'draft',
        scheduledDate: `${activeMonthKey}-${day}`,
        scheduledTime: '12:00',
        platforms: ['instagram', 'youtube'],
        approvalGranted: false,
        reviewNote: '',
        captionStyle: baseStyle,
        captions: [
          {
            startSec: 0,
            endSec: Math.min(4.5, dur * 0.45),
            text: hookText.slice(0, 180),
            emphasisWord: hookText.split(/\s+/)[0] || '',
          },
          {
            startSec: Number(Math.min(4.5, dur * 0.45).toFixed(1)),
            endSec: dur,
            text: summaryText.slice(0, 200),
            emphasisWord: ch.title.split(/\s+/)[0] || '',
          },
        ],
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        watchRate: 0,
        localVideoUrl: uploadedVideoUrl || undefined,
        sourceIsAudio: uploadedSourceIsAudio || undefined,
      };
    });

    if (uploadedVideoUrl && uploadedSourceFileRef.current) {
      void saveSourceVideoBlob(
        projectId,
        ownerId,
        uploadedSourceFileRef.current.name || uploadedFileName || 'source.mp4',
        uploadedSourceFileRef.current
      ).catch(() => {});
    }

    await onCreateGeneratedBatch(projectRecord, batchReels);
    if (batchReels[0]) onSelectReel(batchReels[0].id);
    notify(`Created ${batchReels.length} draft reels from chapters`);
  };

  const handleBatchExportSelected = async () => {
    const targets = reels.filter((r) => selectedIds.has(r.id));
    if (targets.length === 0 || isBatchExporting) return;

    setIsBatchExporting(true);
    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const reel = targets[i];
      setBatchExportStatus(`Exporting ${i + 1} of ${targets.length}: ${reel.title}...`);
      try {
        const sfxPrefs = readReelSfxPrefs(reel.id);
        const mixer = readReelMixerPrefs(reel.id);
        const music = readReelMusicPrefs(reel.id);
        const cues = sfxPrefs.enabled
          ? buildAutoSfxCues(reel.captions, reel.durationSec || 30, sfxPrefs).filter((c) => !c.muted)
          : [];
        const activeCustomCues = cues.filter((c) => isCustomSfxId(c.sfxId));
        const customSfxBlob =
          activeCustomCues.length > 0
            ? await buildCustomSfxMixWav({
                cues: activeCustomCues.map((c) => ({ sfxId: c.sfxId, triggerSec: c.triggerSec })),
                customBlobs: customSfxBlobs,
                durationSec: reel.durationSec || 30,
                sfxVolume: mixer.sfxVolume,
              })
            : null;
        const builtInCues = cues
          .filter((c) => !isCustomSfxId(c.sfxId))
          .map((c) => ({ sfxId: c.sfxId, triggerSec: c.triggerSec }));

        const ratio = reel.captionStyle.aspectRatio || '9:16';
        const dims =
          ratio === '16:9'
            ? { width: 1280, height: 720 }
            : ratio === '1:1'
              ? { width: 1080, height: 1080 }
              : ratio === '4:5'
                ? { width: 1080, height: 1350 }
                : { width: 1080, height: 1920 };
        const safeName =
          `${reel.title || 'reel'}`
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 48) || `reel-${i + 1}`;
        const filename = `${safeName}.mp4`;

        let sourceBlob: Blob | null = null;
        if (reel.localVideoUrl) {
          try {
            const resp = await fetch(reel.localVideoUrl);
            if (resp.ok) sourceBlob = await resp.blob();
          } catch {
            sourceBlob = null;
          }
        }

        const customMusicBlob = await resolveMusicBlobForExport(
          music.trackId,
          async (rawId) => customMusicBlobs[rawId] ?? (await getCustomMusicBlob(rawId).catch(() => null))
        );

        const staged = sourceBlob
          ? await stageReelViaServer(
              {
                sourceBlob,
                sourceVolume: mixer.sourceVolume,
                voiceVolume: mixer.voiceVolume,
                musicVolume: mixer.musicVolume,
                musicTrackId: music.trackId,
                duckingEnabled: music.duckingEnabled,
                duckLevel: music.duckLevel,
                customMusicBlob,
                customSfxBlob,
                sfxCues: builtInCues,
                sfxVolume: mixer.sfxVolume,
                width: dims.width,
                height: dims.height,
                startSec: reel.startSec || 0,
                durationSec: reel.durationSec || 30,
                focalX: reel.captionStyle.focalX ?? 50,
                focalY: reel.captionStyle.focalY ?? 45,
                videoScale: reel.captionStyle.videoScale ?? 100,
                fitMode: reel.captionStyle.fitMode || 'contain_blur',
                audioPreset: reel.captionStyle.audioPreset || 'studio_voice',
                burnCaptions: !hiddenCaptionIds.has(reel.id),
                format: 'mp4',
                captionStyle: { ...reel.captionStyle },
                captions: reel.captions,
              },
              filename
            )
          : await stageCardRenderViaServer(
              {
                thumbnailUrl: reel.thumbnailUrl,
                voiceVolume: mixer.voiceVolume,
                musicVolume: mixer.musicVolume,
                musicTrackId: music.trackId,
                duckingEnabled: music.duckingEnabled,
                duckLevel: music.duckLevel,
                customMusicBlob,
                sfxCues: builtInCues,
                sfxVolume: mixer.sfxVolume,
                width: dims.width,
                height: dims.height,
                durationSec: Math.min(45, Math.max(3, reel.durationSec || 15)),
                focalX: reel.captionStyle.focalX ?? 50,
                focalY: reel.captionStyle.focalY ?? 45,
                videoScale: reel.captionStyle.videoScale ?? 100,
                fitMode: reel.captionStyle.fitMode || 'contain_blur',
                burnCaptions: !hiddenCaptionIds.has(reel.id),
                format: 'mp4',
                captionStyle: { ...reel.captionStyle },
                captions: reel.captions,
              },
              filename
            );

        registerStagedDownload({
          id: staged.token,
          filename: staged.filename || filename,
          url: staged.downloadUrl,
          sizeBytes: staged.size || 0,
          contentType: staged.contentType || 'video/mp4',
          durationSec: staged.durationSec,
          hasAudio: staged.hasAudio,
          expiresAt: staged.expiresAt,
          autoTrigger: false,
        });
        succeeded += 1;
      } catch (err) {
        console.error('Batch export item failed:', reel.title, err);
        failed += 1;
      }
    }

    setIsBatchExporting(false);
    setBatchExportStatus(
      failed > 0
        ? `Ready: ${succeeded} staged in Downloads (${failed} failed).`
        : `Ready: ${succeeded} reel${succeeded === 1 ? '' : 's'} queued in Downloads tray.`
    );
    window.setTimeout(() => setBatchExportStatus(''), 6000);
  };

  const handledIncomingSourceRef = useRef<IncomingDownloadedSource | null>(null);
  // Load a video selected from the "Import & Downloaded video" page straight into Studio's importer
  useEffect(() => {
    if (!incomingDownloadedSource) {
      handledIncomingSourceRef.current = null;
      return;
    }
    if (handledIncomingSourceRef.current === incomingDownloadedSource) return;
    handledIncomingSourceRef.current = incomingDownloadedSource;
    const { record, blob, objectUrl } = incomingDownloadedSource;
    setStudioError('');
    setSavedToDownloadsNotice('');
    setSourceOpen(true);
    setSourceTitle(record.title);
    setSourceDuration(Math.max(10, Math.round(record.durationSec || 30)));
    setSourceThumbnailUrl(record.thumbnailUrl || '');
    setSourceTranscript(record.transcript || '');

    if (record.sourceType === 'youtube' && !record.hasOriginalMedia && record.youtubeVideoId) {
      uploadedSourceFileRef.current = null;
      setImportMode('youtube');
      setUploadedFileName('');
      setUploadedVideoUrl('');
      setYoutubeUrl(record.youtubeUrl || `https://www.youtube.com/watch?v=${record.youtubeVideoId}`);
      setYoutubeMeta({
        videoId: record.youtubeVideoId,
        canonicalUrl: record.youtubeUrl || `https://www.youtube.com/watch?v=${record.youtubeVideoId}`,
        title: record.title,
        author: record.channelName || 'YouTube',
        thumbnailUrl: record.thumbnailUrl || `https://i.ytimg.com/vi/${record.youtubeVideoId}/hqdefault.jpg`,
        durationSec: Math.max(10, Math.round(record.durationSec || 30)),
        transcriptSource: record.transcript && record.transcript.trim().length > 15 ? 'captions' : 'none',
      });
      setStudioNotice(
        `Loaded "${record.title}" from Import & Downloaded video. Adjust settings and click "Generate reels".`
      );
    } else if (blob) {
      const reconstructedFile = new File([blob], record.fileName || `${record.title}.mp4`, {
        type: record.mimeType || blob.type || 'video/mp4',
      });
      uploadedSourceFileRef.current = reconstructedFile;
      setImportMode('upload');
      setYoutubeMeta(null);
      setUploadedFileName(reconstructedFile.name);
      setUploadedVideoUrl(objectUrl);
      setUploadedSourceIsAudio(isAudioFileOrMime(reconstructedFile.name, reconstructedFile.type));
      setStudioNotice(
        `Loaded "${record.title}" from Import & Downloaded video. Adjust settings and click "Generate reels".`
      );
    }

    onClearIncomingSource?.();
  }, [incomingDownloadedSource, onClearIncomingSource]);

  const handleGenerateSocialCopy = async () => {
    if (!activeReel || isGeneratingCopy) return;
    setIsGeneratingCopy(true);
    setSocialCopyError('');
    try {
      const captionsExcerpt = activeReel.captions
        .map((c) => c.text)
        .filter(Boolean)
        .join(' ');
      const res = await fetch('/api/ai/social-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeReel.title,
          hook: activeReel.hook,
          description: activeReel.description,
          transcript: captionsExcerpt,
          platforms: activeReel.platforms,
          tone: copyTone,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        postCaption?: string;
        hashtags?: string[];
        titleOptions?: string[];
        bestTimeTip?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate social copy.');
      }
      setSocialCopyResult({
        postCaption: data.postCaption || '',
        hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
        titleOptions: Array.isArray(data.titleOptions) ? data.titleOptions : [],
        bestTimeTip: data.bestTimeTip || '',
      });
    } catch (error) {
      setSocialCopyError(error instanceof Error ? error.message : 'Could not generate social copy.');
    } finally {
      setIsGeneratingCopy(false);
    }
  };

  const handleAppendHashtag = (tag: string) => {
    if (!activeReel) return;
    const current = activeReel.description || '';
    if (current.toLowerCase().includes(tag.toLowerCase())) return;
    const next = current.trim() ? `${current.trim()} ${tag}` : tag;
    void onUpdateReel({ ...activeReel, description: next.slice(0, 1200) });
    notify(`Added ${tag}`);
  };

  const handleReviewReel = async () => {
    if (!activeReel || isReviewingReel) return;
    setIsReviewingReel(true);
    setReviewError('');
    try {
      const res = await fetch('/api/ai/review-reel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeReel.title,
          hook: activeReel.hook,
          description: activeReel.description,
          durationSec: activeReel.durationSec,
          platforms: activeReel.platforms,
          captions: activeReel.captions.map((c) => ({
            text: c.text,
            startSec: c.startSec,
            endSec: c.endSec,
          })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        overallScore?: number;
        hookScore?: number;
        pacingScore?: number;
        clarityScore?: number;
        ctaScore?: number;
        summary?: string;
        strengths?: string[];
        improvements?: Array<{
          issue: string;
          fix: string;
          applyField: '' | 'hook' | 'title' | 'description';
          suggestedText: string;
        }>;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not review this reel.');
      }
      setReelReview({
        overallScore: Number(data.overallScore || 0),
        hookScore: Number(data.hookScore || 0),
        pacingScore: Number(data.pacingScore || 0),
        clarityScore: Number(data.clarityScore || 0),
        ctaScore: Number(data.ctaScore || 0),
        summary: data.summary || '',
        strengths: Array.isArray(data.strengths) ? data.strengths : [],
        improvements: Array.isArray(data.improvements) ? data.improvements : [],
      });
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : 'Could not review this reel.');
    } finally {
      setIsReviewingReel(false);
    }
  };

  const handleGenerateHooks = async () => {
    if (!activeReel || isGeneratingHooks) return;
    setIsGeneratingHooks(true);
    setHookError('');
    try {
      const captionsExcerpt = activeReel.captions
        .map((c) => c.text)
        .filter(Boolean)
        .join(' ');
      const res = await fetch('/api/ai/generate-hooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeReel.title,
          currentHook: activeReel.hook,
          description: activeReel.description,
          transcript: captionsExcerpt,
          platforms: activeReel.platforms,
          style: hookStyle,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        hooks?: Array<{ text: string; angle: string; emphasisWord: string; reason: string }>;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate hook options.');
      }
      setHookOptions(Array.isArray(data.hooks) ? data.hooks : []);
    } catch (error) {
      setHookError(error instanceof Error ? error.message : 'Could not generate hook options.');
    } finally {
      setIsGeneratingHooks(false);
    }
  };

  const handleApplyHook = (
    option: { text: string; emphasisWord: string },
    applyToOpeningCaption: boolean
  ) => {
    if (!activeReel) return;
    const nextHook = option.text.trim().slice(0, 240);
    let nextCaptions = activeReel.captions;
    if (applyToOpeningCaption) {
      if (activeReel.captions.length > 0) {
        nextCaptions = activeReel.captions.map((seg, idx) =>
          idx === 0
            ? {
                ...seg,
                text: nextHook,
                emphasisWord: option.emphasisWord || seg.emphasisWord,
              }
            : seg
        );
      } else {
        nextCaptions = [
          {
            startSec: 0,
            endSec: Math.min(4, activeReel.durationSec || 4),
            text: nextHook,
            emphasisWord: option.emphasisWord || '',
          },
        ];
      }
      setSeekSec(0.05);
    }
    void onUpdateReel({
      ...activeReel,
      hook: nextHook,
      captions: nextCaptions,
    });
    notify(applyToOpeningCaption ? 'Applied hook to reel & opening caption' : 'Updated opening hook');
  };

  const toggleSelectReel = (id: string) => {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setConfirmBulkDelete(false);
    if (selectedIds.size === reels.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(reels.map((r) => r.id)));
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
    setConfirmBulkDelete(false);
  };

  const handleConfirmBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    await onDeleteReels(ids);
    exitSelectMode();
    notify(`Deleted ${ids.length} reel${ids.length === 1 ? '' : 's'}`);
  };

  const runGenerateReels = async (overrides?: {
    title?: string;
    transcript?: string;
    durationSec?: number;
    videoUrl?: string;
    thumbnailUrl?: string;
    autoTriggered?: boolean;
  }) => {
    setStudioError('');
    setStudioNotice('');
    const effectiveTranscript = (overrides?.transcript ?? sourceTranscript).trim();
    const effectiveTitle = (overrides?.title ?? sourceTitle).trim() || 'Untitled Long Video';
    const effectiveDuration = overrides?.durationSec ?? sourceDuration;
    const effectiveVideoUrl = overrides?.videoUrl ?? uploadedVideoUrl;
    const effectiveThumb = (overrides?.thumbnailUrl ?? sourceThumbnailUrl).trim();
    const safeCount = clampNumber(Math.round(targetReelCount || 4), 1, 20);
    const safeTargetDur = clampNumber(Math.round(targetReelDurationSec || 30), 5, 120);
    const safeStartOffset = clampNumber(
      Math.round(targetStartSec || 0),
      0,
      Math.max(0, Math.floor((effectiveDuration || 600) - 5))
    );

    if (effectiveTranscript.length < 15) {
      setStudioError('Upload a video with speech or paste a transcript (at least 15 characters) first.');
      return;
    }

    setIsGenerating(true);
    setStudioNotice(
      overrides?.autoTriggered
        ? `AI editor is analyzing the best moments to create ${safeCount} high-retention reels (~${safeTargetDur}s each)...`
        : safeStartOffset > 0
          ? `Analyzing transcript from ${formatTimecode(safeStartOffset)} for the top ${safeCount} viral moments (~${safeTargetDur}s each)...`
          : `Analyzing transcript for the top ${safeCount} viral moments (~${safeTargetDur}s each)...`
    );
    try {
      const res = await fetch('/api/ai/generate-reels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: effectiveTitle,
          transcript: effectiveTranscript,
          durationSec: effectiveDuration,
          targetCount: safeCount,
          targetDurationSec: safeTargetDur,
          startSec: safeStartOffset,
          monthKey: activeMonthKey,
        }),
      });
      const data = (await res.json()) as {
        reels?: Array<{
          title: string;
          hook: string;
          description: string;
          engagementReason?: string;
          startSec: number;
          endSec: number;
          recommendedPlatforms: string[];
          suggestedDay: number;
          suggestedTime: string;
          captions: CaptionSegment[];
        }>;
        error?: string;
      };

      if (!res.ok || !data.reels || data.reels.length === 0) {
        throw new Error(data.error || 'No reels were generated from that input.');
      }

      const projectId = `proj_${Date.now()}`;
      const hasPreBg = Boolean(bgVisualUrl && bgVisualType);
      const project: LongVideoProject = {
        id: projectId,
        ownerId,
        title: effectiveTitle,
        sourceType: effectiveVideoUrl ? 'upload' : 'transcript',
        durationSec: effectiveDuration,
        transcript: effectiveTranscript.slice(0, 14000),
        thumbnailUrl: effectiveThumb || STUDIO_MEDIA.longVideoThumb,
        reelCount: data.reels.length,
        localVideoUrl: effectiveVideoUrl || undefined,
        sourceIsAudio: uploadedSourceIsAudio || undefined,
        ...(hasPreBg
          ? {
              visualMediaUrl: bgVisualUrl,
              visualMediaType: bgVisualType || undefined,
              visualMediaName: bgVisualName,
            }
          : {}),
      };

      const fallbackThumbs = effectiveThumb
        ? [effectiveThumb]
        : [
            STUDIO_MEDIA.founderReel,
            STUDIO_MEDIA.workshopReel,
            STUDIO_MEDIA.deskReel,
            STUDIO_MEDIA.keynoteReel,
          ];

      const [yearStr, monthStr] = activeMonthKey.split('-');
      const maxDay = new Date(Number(yearStr), Number(monthStr), 0).getDate();
      const newInsights: Record<string, { label?: string; reason: string }> = {};
      const baseTs = Date.now();

      const generatedReels: ReelRecord[] = data.reels.map((item, idx) => {
        const reelId = `reel_${baseTs}_${idx}`;
        const fallbackStart = safeStartOffset + idx * safeTargetDur;
        const rawStart = Math.max(
          safeStartOffset,
          Math.round(Number.isFinite(Number(item.startSec)) ? Number(item.startSec) : fallbackStart)
        );
        const maxStart = Math.max(0, Math.floor(effectiveDuration - 5));
        const start = Math.min(rawStart, maxStart);
        const desiredEnd = start + safeTargetDur;
        const end = Math.max(start + 5, Math.min(Math.max(effectiveDuration, start + safeTargetDur), Math.round(item.endSec || desiredEnd)));
        const cappedEnd = Math.min(start + 120, Math.max(start + 5, end));
        const dur = Math.max(5, Math.min(120, cappedEnd - start));
        const day = String(clampNumber(Number(item.suggestedDay || 2 + ((idx * 3) % Math.max(1, maxDay - 2))), 1, maxDay)).padStart(2, '0');
        const validPlatforms = (item.recommendedPlatforms || ['instagram'])
          .filter((p): p is SocialPlatform =>
            ['facebook', 'mojo', 'instagram', 'youtube', 'tiktok', 'linkedin', 'snapchat'].includes(p)
          )
          .slice(0, 7);

        const rawCaps = (item.captions || []).slice(0, 40);
        const rawMaxEnd = rawCaps.reduce((mx, seg) => Math.max(mx, Number(seg.endSec || 0)), 0);
        const capScale = rawMaxEnd > 0.5 && rawMaxEnd > dur ? dur / rawMaxEnd : 1;
        const cleanedCaptions = rawCaps.map((seg, cIdx) => {
          const scaledStart = Number(seg.startSec ?? cIdx * 4) * capScale;
          const scaledEnd = Number(seg.endSec ?? (cIdx + 1) * 4) * capScale;
          const s = Number(clampNumber(scaledStart, 0, Math.max(0, dur - 0.5)).toFixed(1));
          const e = Number(clampNumber(Math.max(s + 0.5, scaledEnd), 0.5, dur).toFixed(1));
          return {
            startSec: s,
            endSec: e,
            text: String(seg.text || '...').slice(0, 220),
            emphasisWord: String(seg.emphasisWord || '').slice(0, 40),
          };
        });

        if (item.engagementReason) {
          newInsights[reelId] = {
            label: `Top moment #${idx + 1}`,
            reason: item.engagementReason,
          };
        }

        return {
          id: reelId,
          ownerId,
          projectId,
          title: String(item.title || `Clip ${idx + 1}`).slice(0, 140),
          hook: String(item.hook || '').slice(0, 240),
          description: String(item.description || '').slice(0, 1000),
          startSec: start,
          endSec: end,
          durationSec: dur,
          thumbnailUrl: fallbackThumbs[idx % fallbackThumbs.length],
          status: 'draft',
          scheduledDate: `${activeMonthKey}-${day}`,
          scheduledTime: /^\d{2}:\d{2}$/.test(item.suggestedTime || '') ? item.suggestedTime : '12:00',
          platforms: validPlatforms.length > 0 ? validPlatforms : ['instagram'],
          approvalGranted: false,
          reviewNote: '',
          captionStyle: activeReel?.captionStyle
            ? { ...activeReel.captionStyle }
            : {
                fontFamily: '"Bebas Neue", sans-serif',
                fontSize: 32,
                placement: 'bottom',
                verticalOffset: 76,
                alignment: 'center',
                preset: 'highlight_active',
                textColor: '#FFFFFF',
                accentColor: '#3B82F6',
                animation: 'pop',
                aspectRatio: '9:16',
                fitMode: 'contain_blur',
                focalX: 50,
                focalY: 45,
                videoScale: 100,
                brandWatermark: '',
                audioPreset: 'studio_voice',
              },
          captions:
            cleanedCaptions.length > 0
              ? cleanedCaptions
              : [{ startSec: 0, endSec: Math.min(5, dur), text: item.hook || item.title, emphasisWord: '' }],
          views: 0,
          likes: 0,
          comments: 0,
          shares: 0,
          watchRate: 0,
          localVideoUrl: effectiveVideoUrl || undefined,
          sourceIsAudio: uploadedSourceIsAudio || undefined,
          ...(hasPreBg
            ? {
                visualMediaUrl: bgVisualUrl,
                visualMediaType: bgVisualType || undefined,
                visualMediaName: bgVisualName,
              }
            : {}),
        };
      });

      setEngagementInsights((prev) => ({ ...prev, ...newInsights }));
      if (effectiveVideoUrl && uploadedSourceFileRef.current) {
        void saveSourceVideoBlob(
          projectId,
          ownerId,
          uploadedSourceFileRef.current.name,
          uploadedSourceFileRef.current
        ).catch((err) => console.warn('Could not persist uploaded source video:', err));
      }
      if (hasPreBg && bgVisualFileRef.current && bgVisualType) {
        void saveVisualMediaBlob(
          projectId,
          ownerId,
          bgVisualFileRef.current.name,
          bgVisualType,
          bgVisualFileRef.current
        ).catch((err) => console.warn('Could not persist background media:', err));
      }
      await onCreateGeneratedBatch(project, generatedReels);
      setSourceOpen(false);
      notify(
        overrides?.autoTriggered
          ? `AI analyzed video & created ${generatedReels.length} reels from best moments`
          : `Created ${generatedReels.length} high-retention reels`
      );
      setStudioNotice(
        `Created ${generatedReels.length} reels ranked from the best high-view, high-like moments.`
      );
    } catch (error) {
      setStudioError(error instanceof Error ? error.message : 'Failed to generate reels.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleVideoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    uploadedSourceFileRef.current = file;
    setStudioError('');
    setStudioNotice('');
    setYoutubeMeta(null);
    setSourceThumbnailUrl('');
    setUploadedFileName(file.name);
    const derivedTitle = sourceTitle.trim() || file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    if (!sourceTitle.trim()) {
      setSourceTitle(derivedTitle);
    }

    const objectUrl = URL.createObjectURL(file);
    const isAudio = isAudioFileOrMime(file.name, file.type);
    setUploadedVideoUrl(objectUrl);
    setUploadedSourceIsAudio(isAudio);
    if (!isAudio) {
      bgVisualFileRef.current = null;
      setBgVisualUrl('');
      setBgVisualType(null);
      setBgVisualName('');
    }

    let measuredDuration = sourceDuration;
    const probe = document.createElement(isAudio ? 'audio' : 'video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        measuredDuration = Math.round(probe.duration);
        setSourceDuration(measuredDuration);
      }
    };
    probe.src = objectUrl;

    // Save every offline uploaded video to Downloaded videos library automatically
    if (onSaveToDownloads) {
      setSavedToDownloadsNotice('');
      void captureVideoMetadataAndThumbnail(file)
        .then((meta) => {
          const nowIso = new Date().toISOString();
          return onSaveToDownloads(
            {
              id: `dl_up_${Date.now()}`,
              ownerId,
              title: derivedTitle,
              sourceType: 'upload',
              fileName: file.name,
              mimeType: file.type || 'video/mp4',
              fileSizeBytes: file.size,
              durationSec: meta.durationSec || measuredDuration || 30,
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
        .then(() => {
          setSavedToDownloadsNotice(`Saved "${derivedTitle}" to Downloaded videos.`);
        })
        .catch((err) => {
          console.warn('Could not save offline upload to Downloaded videos:', err);
        });
    }

    setIsTranscribing(true);
    setStudioNotice(
      autoAnalyzeOnUpload
        ? 'Transcribing speech so AI editor can auto-pick your highest-retention reels...'
        : 'Extracting audio track and transcribing speech...'
    );
    try {
      const { audioBase64, mimeType, durationSec } = await extractAudioBase64(file, 45);
      if (durationSec > 0) {
        measuredDuration = durationSec;
        setSourceDuration(durationSec);
      }

      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64, mimeType }),
      });
      const data = (await res.json()) as { transcript?: string; error?: string };
      if (!res.ok || !data.transcript) {
        throw new Error(data.error || 'Could not transcribe audio track.');
      }
      setSourceTranscript(data.transcript);
      setIsTranscribing(false);

      if (autoAnalyzeOnUpload) {
        await runGenerateReels({
          title: derivedTitle,
          transcript: data.transcript,
          durationSec: measuredDuration,
          videoUrl: objectUrl,
          autoTriggered: true,
        });
      } else {
        setStudioNotice('Transcript ready. Adjust reel count and click Generate reels.');
      }
    } catch (error) {
      setStudioError(
        error instanceof Error
          ? `${error.message} You can also paste or edit the transcript below.`
          : 'Audio transcription unavailable. You can paste the transcript below.'
      );
      setStudioNotice('');
      setIsTranscribing(false);
    }
  };

  const handleImportYouTube = async () => {
    const trimmed = youtubeUrl.trim();
    if (!trimmed) {
      setStudioError('Paste a YouTube video URL first.');
      return;
    }

    setStudioError('');
    setStudioNotice('Fetching YouTube video details and captions...');
    setIsFetchingYoutube(true);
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
        transcriptSource?: 'captions' | 'description' | 'url_context' | 'none';
        captionLanguage?: string;
        hasCaptions?: boolean;
        warning?: string;
        error?: string;
      };

      if (!res.ok || !data.videoId) {
        throw new Error(data.error || 'Could not load that YouTube video.');
      }

      const nextTitle = data.title || `YouTube Video (${data.videoId})`;
      const nextDuration = clampNumber(Math.round(data.durationSec || 30), 5, 14400);
      const nextThumb = data.thumbnailUrl || '';
      const nextTranscript = data.transcript || '';

      setUploadedFileName('');
      setUploadedVideoUrl('');
      setSourceTitle(nextTitle);
      setSourceDuration(nextDuration);
      setSourceThumbnailUrl(nextThumb);
      setSourceTranscript(nextTranscript);
      setYoutubeMeta({
        videoId: data.videoId,
        canonicalUrl: data.canonicalUrl || `https://www.youtube.com/watch?v=${data.videoId}`,
        title: nextTitle,
        author: data.author || '',
        thumbnailUrl: nextThumb,
        durationSec: nextDuration,
        transcriptSource: data.transcriptSource || 'none',
        captionLanguage: data.captionLanguage,
        warning: data.warning,
      });

      // Automatically save the fetched YouTube video card into Downloaded videos
      if (onSaveToDownloads) {
        const ytVideoId = data.videoId;
        const ytCanonical = data.canonicalUrl || `https://www.youtube.com/watch?v=${ytVideoId}`;
        const ytThumb = nextThumb || `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg`;
        const cardDur = Math.max(10, Math.min(30, Math.round(nextDuration || 30)));
        const slug = nextTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || ytVideoId;
        setSavedToDownloadsNotice('Saving to Downloaded videos...');
        void renderCardViaServer({
          thumbnailUrl: ytThumb,
          width: 1280,
          height: 720,
          durationSec: cardDur,
          focalX: 50,
          focalY: 45,
          videoScale: 100,
          fitMode: 'contain_blur',
          burnCaptions: false,
          format: 'mp4',
        })
          .then((rendered) => {
            const nowIso = new Date().toISOString();
            return onSaveToDownloads(
              {
                id: `dl_yt_${ytVideoId}`,
                ownerId,
                title: nextTitle,
                sourceType: 'youtube',
                fileName: `${slug}.mp4`,
                mimeType: rendered.mimeType,
                fileSizeBytes: rendered.blob.size,
                durationSec: rendered.durationSec,
                width: rendered.width,
                height: rendered.height,
                thumbnailUrl: ytThumb,
                youtubeUrl: ytCanonical,
                youtubeVideoId: ytVideoId,
                channelName: data.author || 'YouTube',
                transcript: nextTranscript.slice(0, 14000),
                hasOriginalMedia: false,
                createdAt: nowIso,
                updatedAt: nowIso,
              },
              rendered.blob
            );
          })
          .then(() => {
            setSavedToDownloadsNotice(`Saved "${nextTitle}" to Downloaded videos.`);
          })
          .catch((err) => {
            console.warn('Could not save YouTube video to Downloaded videos:', err);
            setSavedToDownloadsNotice('');
          });
      }

      setIsFetchingYoutube(false);

      if (autoAnalyzeOnUpload && data.hasCaptions && nextTranscript.trim().length >= 15) {
        await runGenerateReels({
          title: nextTitle,
          transcript: nextTranscript,
          durationSec: nextDuration,
          videoUrl: '',
          thumbnailUrl: nextThumb,
          autoTriggered: true,
        });
      } else if (nextTranscript.trim().length >= 15) {
        setStudioNotice(
          data.warning ||
            'YouTube captions loaded. Review reel count and click Generate reels.'
        );
      } else {
        setStudioNotice(
          data.warning ||
            'YouTube video loaded. Add transcript notes below or upload the video file to auto-transcribe.'
        );
      }
    } catch (error) {
      setStudioError(
        error instanceof Error ? error.message : 'Unable to fetch that YouTube URL.'
      );
      setStudioNotice('');
      setIsFetchingYoutube(false);
    }
  };

  const handleCreateSingleYouTubeReel = async () => {
    if (!youtubeMeta) {
      setStudioError('Fetch a YouTube URL first.');
      return;
    }
    setStudioError('');
    setStudioNotice('');
    setIsGenerating(true);
    try {
      const effectiveTitle = (sourceTitle.trim() || youtubeMeta.title || `YouTube Video (${youtubeMeta.videoId})`).slice(0, 140);
      const effectiveTranscript = sourceTranscript.trim();
      const totalDuration = clampNumber(Math.round(sourceDuration || youtubeMeta.durationSec || 30), 5, 14400);
      const reelDuration = clampNumber(Math.round(targetReelDurationSec || totalDuration || 30), 5, 120);
      const reelStart = clampNumber(Math.round(targetStartSec || 0), 0, Math.max(0, totalDuration - 5));
      const effectiveThumb =
        sourceThumbnailUrl ||
        youtubeMeta.thumbnailUrl ||
        `https://i.ytimg.com/vi/${youtubeMeta.videoId}/hqdefault.jpg`;

      const wordsSource = effectiveTranscript || effectiveTitle;
      const sentences = wordsSource
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const rawChunks: string[] = [];
      if (sentences.length >= 2) {
        for (const s of sentences) {
          if (s.length <= 95) {
            rawChunks.push(s);
          } else {
            const words = s.split(/\s+/);
            for (let i = 0; i < words.length; i += 10) {
              rawChunks.push(words.slice(i, i + 10).join(' '));
            }
          }
          if (rawChunks.length >= 16) break;
        }
      } else {
        const words = wordsSource.split(/\s+/).filter(Boolean);
        for (let i = 0; i < words.length; i += 8) {
          rawChunks.push(words.slice(i, i + 8).join(' '));
          if (rawChunks.length >= 12) break;
        }
      }

      const safeChunks = rawChunks.length > 0 ? rawChunks : [effectiveTitle];
      const step = reelDuration / safeChunks.length;
      const captions: CaptionSegment[] = safeChunks.map((text, idx) => {
        const startSec = Number((idx * step).toFixed(1));
        const endSec = Number(Math.min(reelDuration, (idx + 1) * step).toFixed(1));
        const words = text.split(/\s+/).filter(Boolean);
        return {
          startSec,
          endSec: Math.max(startSec + 0.5, endSec),
          text: text.slice(0, 220),
          emphasisWord: (words.find((w) => w.length >= 5) || words[0] || '').replace(/[^\w'-]/g, '').slice(0, 40),
        };
      });

      const baseTs = Date.now();
      const projectId = `proj_${baseTs}`;
      const project: LongVideoProject = {
        id: projectId,
        ownerId,
        title: effectiveTitle,
        sourceType: 'transcript',
        durationSec: totalDuration,
        transcript: (effectiveTranscript || effectiveTitle).slice(0, 14000),
        thumbnailUrl: effectiveThumb,
        reelCount: 1,
      };

      const [yearStr, monthStr] = activeMonthKey.split('-');
      const maxDay = new Date(Number(yearStr), Number(monthStr), 0).getDate();
      const day = String(clampNumber(new Date().getDate(), 1, maxDay)).padStart(2, '0');
      const hookText = (captions[0]?.text || effectiveTitle).slice(0, 240);
      const descriptionParts = [
        effectiveTitle,
        youtubeMeta.author ? `Source: ${youtubeMeta.author}` : '',
        youtubeMeta.canonicalUrl ? youtubeMeta.canonicalUrl : '',
      ].filter(Boolean);

      const newReel: ReelRecord = {
        id: `reel_${baseTs}_0`,
        ownerId,
        projectId,
        title: effectiveTitle,
        hook: hookText,
        description: descriptionParts.join(' • ').slice(0, 1000),
        startSec: reelStart,
        endSec: reelStart + reelDuration,
        durationSec: reelDuration,
        thumbnailUrl: effectiveThumb,
        status: 'draft',
        scheduledDate: `${activeMonthKey}-${day}`,
        scheduledTime: '12:00',
        platforms: ['instagram', 'youtube'],
        approvalGranted: false,
        reviewNote: '',
        captionStyle: activeReel?.captionStyle
          ? { ...activeReel.captionStyle }
          : {
              fontFamily: '"Bebas Neue", sans-serif',
              fontSize: 32,
              placement: 'bottom',
              verticalOffset: 76,
              alignment: 'center',
              preset: 'highlight_active',
              textColor: '#FFFFFF',
              accentColor: '#3B82F6',
              animation: 'pop',
              aspectRatio: '9:16',
              fitMode: 'contain_blur',
              focalX: 50,
              focalY: 45,
              videoScale: 100,
              brandWatermark: '',
              audioPreset: 'studio_voice',
            },
        captions,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        watchRate: 0,
      };

      await onCreateGeneratedBatch(project, [newReel]);
      setSourceOpen(false);
      notify('Reel created from YouTube link — ready to export or save');
      setStudioNotice('Reel created from YouTube link. Edit captions, then click Export or Save video.');
    } catch (error) {
      setStudioError(error instanceof Error ? error.message : 'Could not create reel from YouTube link.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateReels = () => void runGenerateReels();

  const handleCreateVariations = async () => {
    setVariationError('');
    setVariationNotice('');
    const sourceProject =
      (activeReel ? projects.find((p) => p.id === activeReel.projectId) : null) ?? projects[0] ?? null;
    const videoTranscript = sourceTranscript.trim() || sourceProject?.transcript || '';
    const videoTitle = sourceTitle.trim() || sourceProject?.title || activeReel?.title || 'Uploaded video';
    const videoDuration = sourceDuration || sourceProject?.durationSec || 600;
    const useVideo = variationSource === 'video';

    if (useVideo && videoTranscript.length < 15) {
      setVariationError('Upload a video or paste a transcript first to generate video-wide variations.');
      return;
    }
    if (!useVideo && !activeReel) {
      setVariationError('Select a reel first to create variations from it.');
      return;
    }

    const safeCount = clampNumber(Math.round(variationCount || 3), 1, 12);
    setIsCreatingVariations(true);
    try {
      const res = await fetch('/api/ai/reel-variations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceMode: useVideo ? 'video' : 'reel',
          reel: activeReel
            ? {
                title: activeReel.title,
                hook: activeReel.hook,
                description: activeReel.description,
                durationSec: activeReel.durationSec,
                captions: activeReel.captions,
              }
            : undefined,
          video: useVideo
            ? {
                title: videoTitle,
                transcript: videoTranscript,
                durationSec: videoDuration,
              }
            : undefined,
          variationCount: safeCount,
          angleFocus: variationGoal,
          monthKey: activeMonthKey,
        }),
      });

      const data = (await res.json()) as {
        variations?: Array<{
          title: string;
          angleLabel?: string;
          engagementReason?: string;
          hook: string;
          description: string;
          startSec: number;
          endSec: number;
          recommendedPlatforms: string[];
          recommendedAnimation?: CaptionAnimation;
          recommendedPreset?: CaptionPreset;
          recommendedPlacement?: CaptionPlacement;
          recommendedAspectRatio?: '9:16' | '16:9' | '1:1' | '4:5';
          suggestedDay: number;
          suggestedTime: string;
          captions: CaptionSegment[];
        }>;
        error?: string;
      };

      if (!res.ok || !data.variations || data.variations.length === 0) {
        throw new Error(data.error || 'No variations returned.');
      }

      const fallbackThumbs = sourceThumbnailUrl
        ? [sourceThumbnailUrl]
        : [
            activeReel?.thumbnailUrl || STUDIO_MEDIA.founderReel,
            STUDIO_MEDIA.workshopReel,
            STUDIO_MEDIA.deskReel,
            STUDIO_MEDIA.keynoteReel,
          ];
      const validAnims: CaptionAnimation[] = ['none', 'pop', 'slide_up', 'bounce', 'typewriter', 'karaoke', 'fade'];
      const validPresets: CaptionPreset[] = PRESET_OPTIONS.map((p) => p.id);
      const validPlacements: CaptionPlacement[] = ['top', 'center', 'bottom'];
      const validRatios = ['9:16', '16:9', '1:1', '4:5'] as const;
      const [yearStr, monthStr] = activeMonthKey.split('-');
      const maxDay = new Date(Number(yearStr), Number(monthStr), 0).getDate();
      const baseTs = Date.now();
      const newInsights: Record<string, { label?: string; reason: string }> = {};

      const projectId =
        (!useVideo && activeReel?.projectId) || sourceProject?.id || `proj_var_${baseTs}`;
      const projectRecord: LongVideoProject = sourceProject ?? {
        id: projectId,
        ownerId,
        title: videoTitle,
        sourceType: uploadedVideoUrl ? 'upload' : 'transcript',
        durationSec: videoDuration,
        transcript: videoTranscript.slice(0, 14000),
        thumbnailUrl: sourceThumbnailUrl || STUDIO_MEDIA.longVideoThumb,
        reelCount: data.variations.length,
        localVideoUrl: uploadedVideoUrl || undefined,
      };

      const variationReels: ReelRecord[] = data.variations.map((item, idx) => {
        const reelId = `reel_var_${baseTs}_${idx}`;
        const maxDur = useVideo ? videoDuration : Math.max(20, activeReel?.durationSec || 45);
        const start = Math.max(0, Math.round(item.startSec || 0));
        const end = Math.max(start + 15, Math.min(maxDur, Math.round(item.endSec || start + 30)));
        const dur = Math.max(10, end - start);
        const day = String(clampNumber(Number(item.suggestedDay || 3 + idx * 2), 1, maxDay)).padStart(2, '0');
        const nextPlacement = validPlacements.includes(item.recommendedPlacement as CaptionPlacement)
          ? (item.recommendedPlacement as CaptionPlacement)
          : activeReel?.captionStyle.placement || 'bottom';
        const nextRatio = validRatios.includes(item.recommendedAspectRatio as (typeof validRatios)[number])
          ? item.recommendedAspectRatio
          : activeReel?.captionStyle.aspectRatio || '9:16';
        const validPlatforms = (item.recommendedPlatforms || ['instagram'])
          .filter((p): p is SocialPlatform =>
            ['facebook', 'mojo', 'instagram', 'youtube', 'tiktok', 'linkedin', 'snapchat'].includes(p)
          )
          .slice(0, 7);

        const cleanedCaptions = (item.captions || []).slice(0, 40).map((seg, cIdx) => ({
          startSec: Number(clampNumber(Number(seg.startSec ?? cIdx * 4), 0, dur - 0.5).toFixed(1)),
          endSec: Number(clampNumber(Number(seg.endSec ?? (cIdx + 1) * 4), 0.5, dur).toFixed(1)),
          text: String(seg.text || '...').slice(0, 220),
          emphasisWord: String(seg.emphasisWord || '').slice(0, 40),
        }));

        if (item.engagementReason || item.angleLabel) {
          newInsights[reelId] = {
            label: item.angleLabel || `Variation ${idx + 1}`,
            reason: item.engagementReason || 'Alternative hook and pacing test',
          };
        }

        return {
          id: reelId,
          ownerId,
          projectId,
          title: String(item.title || `Variation ${idx + 1}`).slice(0, 140),
          hook: String(item.hook || '').slice(0, 240),
          description: String(item.description || '').slice(0, 1000),
          startSec: start,
          endSec: end,
          durationSec: dur,
          thumbnailUrl: useVideo
            ? fallbackThumbs[idx % fallbackThumbs.length]
            : activeReel?.thumbnailUrl || fallbackThumbs[0],
          status: 'draft',
          scheduledDate: `${activeMonthKey}-${day}`,
          scheduledTime: /^\d{2}:\d{2}$/.test(item.suggestedTime || '') ? item.suggestedTime : '12:00',
          platforms: validPlatforms.length > 0 ? validPlatforms : ['instagram'],
          approvalGranted: false,
          reviewNote: '',
          captionStyle: {
            ...(activeReel?.captionStyle || {
              fontFamily: '"Bebas Neue", sans-serif',
              fontSize: 32,
              alignment: 'center' as CaptionAlignment,
              textColor: '#FFFFFF',
              accentColor: '#2563EB',
              fitMode: 'contain_blur' as VideoFitMode,
              focalX: 50,
              focalY: 45,
              videoScale: 100,
              brandWatermark: '',
              audioPreset: 'studio_voice' as AudioPreset,
            }),
            placement: nextPlacement,
            verticalOffset: nextPlacement === 'top' ? 20 : nextPlacement === 'center' ? 52 : 76,
            animation: validAnims.includes(item.recommendedAnimation as CaptionAnimation)
              ? item.recommendedAnimation
              : activeReel?.captionStyle.animation || 'pop',
            preset: validPresets.includes(item.recommendedPreset as CaptionPreset)
              ? (item.recommendedPreset as CaptionPreset)
              : activeReel?.captionStyle.preset || 'highlight_active',
            aspectRatio: nextRatio,
          },
          captions:
            cleanedCaptions.length > 0
              ? cleanedCaptions
              : activeReel?.captions || [{ startSec: 0, endSec: 5, text: item.hook || item.title, emphasisWord: '' }],
          views: 0,
          likes: 0,
          comments: 0,
          shares: 0,
          watchRate: 0,
          localVideoUrl: useVideo
            ? uploadedVideoUrl || sourceProject?.localVideoUrl || undefined
            : activeReel?.localVideoUrl || uploadedVideoUrl || undefined,
        };
      });

      setEngagementInsights((prev) => ({ ...prev, ...newInsights }));
      await onCreateGeneratedBatch(projectRecord, variationReels);
      setVariationNotice(`Created ${variationReels.length} variations and loaded the first cut.`);
      notify(`Created ${variationReels.length} reel variations`);
      setVariationsOpen(false);
    } catch (error) {
      setVariationError(error instanceof Error ? error.message : 'Could not create variations.');
    } finally {
      setIsCreatingVariations(false);
    }
  };

  const handleRunAiEditor = async (instructionOverride?: string) => {
    if (!activeReel) return;
    const prompt = (instructionOverride ?? aiCommand).trim();
    setAiEditError('');
    setAiEditSummary('');
    setIsAiEditing(true);
    try {
      const snapshot = {
        ...activeReel,
        captionStyle: { ...activeReel.captionStyle },
        captions: activeReel.captions.map((c) => ({ ...c })),
      };
      const res = await fetch('/api/ai/edit-reel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction: prompt,
          reel: {
            title: activeReel.title,
            hook: activeReel.hook,
            description: activeReel.description,
            durationSec: activeReel.durationSec,
            captions: activeReel.captions,
            captionStyle: activeReel.captionStyle,
          },
        }),
      });
      const data = (await res.json()) as {
        editSummary?: string;
        title?: string;
        hook?: string;
        description?: string;
        captions?: CaptionSegment[];
        recommendedAnimation?: CaptionAnimation;
        recommendedPreset?: CaptionPreset;
        recommendedPlacement?: CaptionPlacement;
        recommendedAudioPreset?: AudioPreset;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'AI edit failed.');

      const validAnims: CaptionAnimation[] = ['none', 'pop', 'slide_up', 'bounce', 'typewriter', 'karaoke', 'fade'];
      const validPresets: CaptionPreset[] = PRESET_OPTIONS.map((p) => p.id);
      const validPlacements: CaptionPlacement[] = ['top', 'center', 'bottom'];
      const validAudio: AudioPreset[] = ['off', 'studio_voice', 'podcast_warm', 'crisp_broadcast', 'noisy_room'];

      const nextPlacement = validPlacements.includes(data.recommendedPlacement as CaptionPlacement)
        ? (data.recommendedPlacement as CaptionPlacement)
        : activeReel.captionStyle.placement;

      const updated: ReelRecord = {
        ...activeReel,
        title: (data.title || activeReel.title).slice(0, 140),
        hook: (data.hook || activeReel.hook).slice(0, 240),
        description: (data.description || activeReel.description).slice(0, 1200),
        captions:
          Array.isArray(data.captions) && data.captions.length > 0
            ? data.captions.slice(0, 40)
            : activeReel.captions,
        captionStyle: {
          ...activeReel.captionStyle,
          animation: validAnims.includes(data.recommendedAnimation as CaptionAnimation)
            ? data.recommendedAnimation
            : activeReel.captionStyle.animation,
          preset: validPresets.includes(data.recommendedPreset as CaptionPreset)
            ? (data.recommendedPreset as CaptionPreset)
            : activeReel.captionStyle.preset,
          placement: nextPlacement,
          verticalOffset:
            nextPlacement === 'top' ? 20 : nextPlacement === 'center' ? 52 : 76,
          audioPreset: validAudio.includes(data.recommendedAudioPreset as AudioPreset)
            ? data.recommendedAudioPreset
            : activeReel.captionStyle.audioPreset,
        },
      };

      setUndoSnapshot(snapshot);
      await onUpdateReel(updated);
      setAiEditSummary(data.editSummary || 'Applied AI polish to captions, style, and copy.');
      if (!instructionOverride) setAiCommand('');
    } catch (error) {
      setAiEditError(error instanceof Error ? error.message : 'AI editor failed.');
    } finally {
      setIsAiEditing(false);
    }
  };

  const handleUndoAiEdit = async () => {
    if (!undoSnapshot) return;
    await onUpdateReel(undoSnapshot);
    setUndoSnapshot(null);
    setAiEditSummary('Restored previous version.');
  };

  const handleStyleChange = (patch: Partial<ReelRecord['captionStyle']>) => {
    if (!activeReel) return;
    const nextStyle = { ...activeReel.captionStyle, ...patch };
    if (patch.placement === 'top' && patch.verticalOffset === undefined) {
      nextStyle.verticalOffset = 20;
    } else if (patch.placement === 'center' && patch.verticalOffset === undefined) {
      nextStyle.verticalOffset = 52;
    } else if (patch.placement === 'bottom' && patch.verticalOffset === undefined) {
      nextStyle.verticalOffset = 76;
    }
    void onUpdateReel({ ...activeReel, captionStyle: nextStyle });
  };

  const handleCaptionEdit = (idx: number, patch: Partial<CaptionSegment>) => {
    if (!activeReel) return;
    const updated = activeReel.captions.map((seg, i) => (i === idx ? { ...seg, ...patch } : seg));
    void onUpdateReel({ ...activeReel, captions: updated });
  };

  const handleAddCaptionLine = () => {
    if (!activeReel || activeReel.captions.length >= 40) return;
    const nextIdx = activeReel.captions.length;
    const lastEnd = activeReel.captions[activeReel.captions.length - 1]?.endSec ?? 0;
    const startSec = Math.min(lastEnd, Math.max(0, activeReel.durationSec - 1));
    const endSec = Math.min(activeReel.durationSec, startSec + 4);
    void onUpdateReel({
      ...activeReel,
      captions: [
        ...activeReel.captions,
        {
          startSec: Number(startSec.toFixed(1)),
          endSec: Number(Math.max(startSec + 0.5, endSec).toFixed(1)),
          text: 'New caption line',
          emphasisWord: '',
        },
      ],
    });
    setSelectedCaptionIdx(nextIdx);
  };

  const handleDeleteCaptionLine = (idx: number) => {
    if (!activeReel) return;
    const nextCaptions = activeReel.captions.filter((_, i) => i !== idx);
    void onUpdateReel({ ...activeReel, captions: nextCaptions });
    setSelectedCaptionIdx((cur) => {
      if (cur === null) return null;
      if (nextCaptions.length === 0) return null;
      if (cur === idx) return null;
      return cur > idx ? cur - 1 : cur;
    });
  };

  const applyTargetReelDuration = (seconds: number) => {
    const clamped = clampNumber(Math.round(seconds), 5, 120);
    setTargetReelDurationSec(clamped);
    setCustomDurationDraft(String(clamped));
  };

  const applyTargetStartSec = (seconds: number) => {
    const maxStart = sourceDuration > 5 ? Math.max(0, Math.floor(sourceDuration - 5)) : 86395;
    const clamped = clampNumber(Math.round(seconds), 0, maxStart);
    setTargetStartSec(clamped);
    setTargetStartDraft(formatTimecode(clamped));
  };

  const getSourceDurationForReel = (targetReel: ReelRecord): number => {
    const proj = projects.find((p) => p.id === targetReel.projectId);
    return proj && proj.durationSec > 0 ? Math.floor(proj.durationSec) : 0;
  };

  const handleUpdateReelTiming = (
    targetReel: ReelRecord,
    nextStartInput: number,
    nextDurationInput: number
  ) => {
    const nextDur = clampNumber(Math.round(nextDurationInput), 5, 120);
    const sourceDur = getSourceDurationForReel(targetReel);
    const maxBySource =
      sourceDur > 5 ? Math.max(0, sourceDur - 5) : 86399 - nextDur;
    const nextStart = clampNumber(
      Math.round(nextStartInput),
      0,
      Math.min(86399 - nextDur, maxBySource)
    );
    const prevStart = Math.round(targetReel.startSec || 0);
    const prevDur = Math.max(1, Math.round(targetReel.durationSec || nextDur));
    const durationChanged = prevDur !== nextDur;
    const startChanged = prevStart !== nextStart;

    let nextCaptions = targetReel.captions;
    if (durationChanged) {
      const ratio = nextDur / prevDur;
      nextCaptions = targetReel.captions.map((seg) => {
        const s = Number(clampNumber(seg.startSec * ratio, 0, Math.max(0, nextDur - 0.5)).toFixed(1));
        const e = Number(clampNumber(Math.max(s + 0.5, seg.endSec * ratio), 0.5, nextDur).toFixed(1));
        return { ...seg, startSec: s, endSec: e };
      });
    }

    if (activeReel && targetReel.id === activeReel.id) {
      setActiveDurationDraft(String(nextDur));
      setActiveStartDraft(formatTimecode(nextStart));
      if (startChanged) {
        setSeekSec(0.01);
      }
    }
    setEditingDurationReelId(null);
    void onUpdateReel({
      ...targetReel,
      startSec: nextStart,
      endSec: nextStart + nextDur,
      durationSec: nextDur,
      captions: nextCaptions,
    });
    notify(
      `"${targetReel.title.slice(0, 24)}" set to ${formatTimecode(nextStart)} – ${formatTimecode(nextStart + nextDur)} (${nextDur}s)`
    );
  };

  const handleUpdateReelDuration = (targetReel: ReelRecord, seconds: number) => {
    handleUpdateReelTiming(targetReel, targetReel.startSec || 0, seconds);
  };

  const handleUpdateActiveReelTiming = (nextStartInput: number, nextDurationInput: number) => {
    if (!activeReel) return;
    handleUpdateReelTiming(activeReel, nextStartInput, nextDurationInput);
  };

  const handleRemoveCaptionLine = (idx: number) => {
    if (!activeReel || activeReel.captions.length <= 1) return;
    void onUpdateReel({
      ...activeReel,
      captions: activeReel.captions.filter((_, i) => i !== idx),
    });
  };

  const handleSaveTemplate = async () => {
    if (!activeReel) return;
    const name = newTemplateName.trim() || `${activeReel.title.split(' ').slice(0, 2).join(' ')} Kit`;
    await onSaveBrandTemplate(name, newTemplateHandle.trim(), {
      ...activeReel.captionStyle,
      brandWatermark: newTemplateHandle.trim() || activeReel.captionStyle.brandWatermark || '',
    });
    setNewTemplateName('');
    notify('Saved brand template');
  };

  const handleRecordVoiceSample = async () => {
    if (isRecordingSample && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingSample(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime =
        typeof MediaRecorder.isTypeSupported === 'function' &&
        MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : typeof MediaRecorder.isTypeSupported === 'function' &&
              MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
      const rec = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        const mime = rec.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunks, { type: mime });
        voiceSampleBlobRef.current = blob;
        if (voiceSampleUrl) URL.revokeObjectURL(voiceSampleUrl);
        setVoiceSampleUrl(URL.createObjectURL(blob));
        setMatchedDubStyle('');
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecordingSample(true);
      setDubError('');
    } catch {
      setDubError('Microphone permission is needed to record a voice reference sample.');
    }
  };

  const handleClearVoiceSample = () => {
    if (voiceSampleUrl) URL.revokeObjectURL(voiceSampleUrl);
    voiceSampleBlobRef.current = null;
    setVoiceSampleUrl('');
    setMatchedDubStyle('');
  };

  const handleDubReel = async () => {
    if (!activeReel) return;
    if (!activeReel.captions || activeReel.captions.length === 0) {
      setDubError('Add at least one caption line in the Captions tab before dubbing.');
      return;
    }
    const langMeta = DUB_LANGUAGES.find((l) => l.code === dubLangCode) ?? DUB_LANGUAGES[0];
    setIsDubbing(true);
    setDubError('');
    setDubSuccess('');
    setMatchedDubStyle('');
    try {
      let voiceSampleBase64: string | undefined;
      let voiceSampleMimeType: string | undefined;
      const sampleBlob = voiceSampleBlobRef.current;
      if (sampleBlob && sampleBlob.size > 0 && sampleBlob.size <= 4 * 1024 * 1024) {
        const bytes = new Uint8Array(await sampleBlob.arrayBuffer());
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        voiceSampleBase64 = btoa(binary);
        voiceSampleMimeType = (sampleBlob.type || 'audio/webm').split(';')[0].trim();
      }

      const res = await fetch('/api/ai/dub-reel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captions: activeReel.captions,
          targetLanguage: langMeta.label,
          languageCode: langMeta.code,
          voice: dubVoice,
          speakingStyle: dubTone,
          voiceSampleBase64,
          voiceSampleMimeType,
        }),
      });
      const data = (await res.json()) as {
        dubbedCaptions?: CaptionSegment[];
        audioBase64?: string;
        mimeType?: string;
        matchedStyle?: string;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voice dubbing failed.');
      }

      const audioUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
      await onUpdateReel({
        ...activeReel,
        captions: data.dubbedCaptions && data.dubbedCaptions.length > 0 ? data.dubbedCaptions : activeReel.captions,
        dubbedAudioUrl: audioUrl,
        dubbedLanguage: langMeta.label,
      });
      if (data.matchedStyle) {
        setMatchedDubStyle(data.matchedStyle);
        setDubSuccess(`Dubbed in ${langMeta.label} (${dubVoice}) matching your voice style. Press Play to preview.`);
      } else {
        setDubSuccess(`Dubbed in ${langMeta.label} (${dubVoice}). Press Play to preview.`);
      }
    } catch (error) {
      setDubError(error instanceof Error ? error.message : 'Dubbing failed.');
    } finally {
      setIsDubbing(false);
    }
  };

  const handleDownloadEnhancedAudio = async () => {
    const mediaUrl = activeReel?.localVideoUrl || activeReel?.dubbedAudioUrl;
    if (!activeReel || !mediaUrl) {
      setAudioStatus('Upload a video/audio file or generate dubbed audio first.');
      return;
    }
    const isDubSource = !activeReel.localVideoUrl && Boolean(activeReel.dubbedAudioUrl);
    setIsExportingWav(true);
    setAudioStatus('Mastering audio track...');
    try {
      const blob = await renderEnhancedWav(
        mediaUrl,
        activeReel.captionStyle.audioPreset || 'studio_voice',
        isDubSource
          ? { startSec: 0, durationSec: Math.min(90, Math.max(5, activeReel.durationSec || 60)) }
          : {
              startSec: activeReel.startSec || 0,
              durationSec: Math.min(120, Math.max(1, activeReel.durationSec || 30)),
            }
      );
      const filename = `${activeReel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36) || 'audio'}-mastered.wav`;
      await stageAndDownloadBlob(blob, filename);
      setAudioStatus('Mastered WAV ready in Downloads tray.');
    } catch (error) {
      setAudioStatus(error instanceof Error ? error.message : 'Audio export failed.');
    } finally {
      setIsExportingWav(false);
    }
  };

  const handleDownloadSrt = async () => {
    if (!activeReel) return;
    const blob = new Blob([buildSrtContent(activeReel)], { type: 'text/plain;charset=utf-8' });
    const filename = `${activeReel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'captions'}.srt`;
    await stageAndDownloadBlob(blob, filename);
    notify('Captions .srt ready to save');
  };

  const togglePlatform = (platform: SocialPlatform) => {
    if (!activeReel) return;
    const exists = activeReel.platforms.includes(platform);
    const next = exists
      ? activeReel.platforms.filter((p) => p !== platform)
      : [...activeReel.platforms, platform].slice(0, 7);
    if (next.length === 0) return;
    void onUpdateReel({ ...activeReel, platforms: next });
  };

  const allBrandTemplates: Array<BrandTemplate & { isStarter?: boolean }> = useMemo(
    () => [
      ...brandTemplates,
      ...STARTER_BRAND_TEMPLATES.map((s) => ({ ...s, ownerId, isStarter: true })),
    ],
    [brandTemplates, ownerId]
  );

  hotkeyHandlerRef.current = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase();
    const isTyping =
      tag === 'input' ||
      tag === 'textarea' ||
      tag === 'select' ||
      Boolean(target?.isContentEditable);

    if (e.key === 'Escape') {
      if (shortcutsOpen) {
        e.preventDefault();
        setShortcutsOpen(false);
        return;
      }
      if (selectedTimelineCueId) {
        setSelectedTimelineCueId(null);
      }
      return;
    }

    if (isTyping) return;

    const mod = e.metaKey || e.ctrlKey;
    const keyLower = e.key.toLowerCase();

    if (mod && keyLower === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        handleRedoEdit();
      } else {
        handleUndoEdit();
      }
      return;
    }
    if (mod && keyLower === 'y') {
      e.preventDefault();
      handleRedoEdit();
      return;
    }
    if (mod || e.altKey) return;

    if (e.key === '?' || (e.shiftKey && e.key === '/')) {
      e.preventDefault();
      setShortcutsOpen((o) => !o);
      return;
    }

    if (!activeReel) return;
    const dur = Math.max(5, activeReel.durationSec || 30);

    if (e.code === 'Space' || keyLower === 'k') {
      e.preventDefault();
      setPlayToggleSeq((n) => n + 1);
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSeekSec(Number(Math.max(0, currentPlaySec - 1).toFixed(2)));
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSeekSec(Number(Math.min(dur, currentPlaySec + 1).toFixed(2)));
      return;
    }
    if (keyLower === 'j') {
      e.preventDefault();
      setSeekSec(Number(Math.max(0, currentPlaySec - 5).toFixed(2)));
      return;
    }
    if (keyLower === 'l') {
      e.preventDefault();
      setSeekSec(Number(Math.min(dur, currentPlaySec + 5).toFixed(2)));
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      setSeekSec(0);
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      setSeekSec(dur);
      return;
    }
    if (keyLower === 'i') {
      e.preventDefault();
      const offset = Math.round(currentPlaySec);
      const nextStart = (activeReel.startSec || 0) + offset;
      const nextDur = Math.max(5, Math.round(dur - offset));
      handleUpdateReelTiming(activeReel, nextStart, nextDur);
      return;
    }
    if (keyLower === 'o') {
      e.preventDefault();
      const nextDur = Math.max(5, Math.min(120, Math.round(currentPlaySec)));
      handleUpdateReelTiming(activeReel, activeReel.startSec || 0, nextDur);
      return;
    }
    if (e.key === '[' || e.key === '{') {
      e.preventDefault();
      const step = e.shiftKey ? 5 : 1;
      handleUpdateReelDuration(activeReel, dur - step);
      return;
    }
    if (e.key === ']' || e.key === '}') {
      e.preventDefault();
      const step = e.shiftKey ? 5 : 1;
      handleUpdateReelDuration(activeReel, dur + step);
      return;
    }
    if (keyLower === 't') {
      e.preventDefault();
      toggleTimelineHidden();
      return;
    }
    if (keyLower === 'm') {
      e.preventDefault();
      handleToggleAllSfx();
      return;
    }
    if (keyLower === 'c') {
      e.preventDefault();
      handleToggleReelCaptions(activeReel.id, !showActiveCaptions);
      return;
    }
    if (keyLower === 'g') {
      e.preventDefault();
      setShowSafeZones((s) => !s);
    }
  };

  return (
    <div className="space-y-5">
      {/* Studio Header Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            Reel studio
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {projects.length > 0
              ? `${projects[0].title} · ${reels.length} ready clips`
              : 'Turn any long video into polished, captioned, multi-platform reels.'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setChaptersOpen((o) => {
                const next = !o;
                if (next) {
                  setSourceOpen(false);
                  setVariationsOpen(false);
                  setBrollOpen(false);
                }
                return next;
              });
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              chaptersOpen
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200/90 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <ListTree className="w-4 h-4" />
            Auto chapters
            {autoChapters.length > 0 && (
              <span className="ml-0.5 text-[11px] font-mono tabular-nums text-blue-600">
                {autoChapters.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setBrollOpen((o) => {
                const next = !o;
                if (next) {
                  setSourceOpen(false);
                  setChaptersOpen(false);
                  setVariationsOpen(false);
                  if (brollLibrary.length === 0 && !isSearchingStock) {
                    void handleSearchFreeStock(deriveStockSeedQuery(), 'all');
                  }
                }
                return next;
              });
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              brollOpen
                ? 'border-teal-600 bg-teal-50 text-teal-700'
                : 'border-slate-200/90 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <Film className="w-4 h-4" />
            Find B-roll
            {activeBrollClips.length > 0 && (
              <span className="ml-0.5 text-[11px] font-mono tabular-nums text-teal-600">
                {activeBrollClips.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setVariationsOpen((o) => {
                const next = !o;
                if (next) {
                  setSourceOpen(false);
                  setChaptersOpen(false);
                  setBrollOpen(false);
                }
                return next;
              });
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              variationsOpen
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200/90 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <Copy className="w-4 h-4" />
            Create variations
          </button>
          <button
            type="button"
            onClick={onOpenThumbnails}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200/90 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            YouTube thumbnail
          </button>
          {activeReel && (
            <button
              type="button"
              onClick={handleDownloadSrt}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200/90 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              SRT
            </button>
          )}
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Open keyboard shortcuts guide"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200/90 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Keyboard className="w-4 h-4" />
            <span className="hidden sm:inline">Shortcuts</span>
            <kbd className="hidden md:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded">
              ?
            </kbd>
          </button>
        </div>
      </div>

      {/* Automated B-roll Finder & Free Stock Library Panel */}
      {brollOpen && activeReel && (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-5">
          <input
            ref={brollUploadInputRef}
            type="file"
            accept="image/*,video/*,.svg,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file && brollUploadTargetId) {
                handleUploadCustomBroll(file, brollUploadTargetId);
              }
              setBrollUploadTargetId(null);
            }}
          />
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">B-roll finder & free stock media</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Browse free stock images, SVG vectors, and videos, or auto-match caption highlights onto the timeline.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBrollOpen(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>
          <FeatureHelpBanner guideId="studio_broll" compact />

          {/* AI Auto-match row */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              {(
                [
                  { id: 'mix', label: 'Mix' },
                  { id: 'photo', label: 'Images' },
                  { id: 'vector', label: 'Vectors' },
                  { id: 'video', label: 'Videos' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBrollPreference(opt.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    brollPreference === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {activeBrollClips.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    updateBrollList([]);
                    setBrollNotice('Cleared timeline B-roll cutaways.');
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-600 cursor-pointer"
                >
                  Clear timeline
                </button>
              )}
              <button
                type="button"
                disabled={isFindingBroll}
                onClick={() => void handleFindBroll()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {isFindingBroll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {isFindingBroll ? 'Finding stock media...' : 'Auto-match highlights'}
              </button>
            </div>
          </div>

          {brollError && <p className="text-xs font-medium text-red-600">{brollError}</p>}
          {!brollError && brollNotice && <p className="text-xs font-medium text-teal-700">{brollNotice}</p>}

          {/* Active Timeline Cutaways */}
          {activeBrollClips.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Inserted on timeline ({activeBrollClips.length})
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {activeBrollClips.map((clip) => (
                  <div
                    key={clip.id}
                    className={`rounded-xl border overflow-hidden bg-white flex flex-col ${
                      clip.enabled ? 'border-slate-200' : 'border-slate-200/70 opacity-60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSeekSec(clip.startSec)}
                      className={`relative aspect-video overflow-hidden cursor-pointer group ${
                        clip.mediaType === 'vector' ? 'bg-slate-900 flex items-center justify-center p-4' : 'bg-slate-900'
                      }`}
                      title="Jump to this B-roll cutaway"
                    >
                      {clip.mediaType === 'video' ? (
                        <video
                          src={clip.url}
                          poster={clip.thumbnailUrl}
                          muted
                          playsInline
                          className="w-full h-full object-cover"
                        />
                      ) : clip.mediaType === 'vector' ? (
                        <img
                          src={clip.url}
                          alt={clip.title}
                          referrerPolicy="no-referrer"
                          className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <img
                          src={clip.thumbnailUrl || clip.url}
                          alt={clip.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      )}
                      <span
                        className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold text-white ${
                          clip.mediaType === 'vector' ? 'bg-indigo-600/90' : 'bg-black/65'
                        }`}
                      >
                        {clip.mediaType === 'video' ? 'VIDEO' : clip.mediaType === 'vector' ? 'VECTOR' : 'IMAGE'}
                      </span>
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/65 text-[10px] font-mono text-white">
                        {formatTimecode(clip.startSec)}–{formatTimecode(clip.endSec)}
                      </span>
                    </button>

                    <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">{clip.keyword}</span>
                          <span className="text-[10px] text-slate-400 shrink-0 truncate max-w-[90px]">{clip.source}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-2 leading-snug">
                          {clip.captionText || clip.reason}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            const next = activeBrollClips.map((c) =>
                              c.id === clip.id ? { ...c, enabled: !c.enabled } : c
                            );
                            updateBrollList(next);
                          }}
                          className={`px-2 py-1 text-[10.5px] font-semibold rounded-md border cursor-pointer ${
                            clip.enabled
                              ? 'bg-teal-50 border-teal-300 text-teal-800'
                              : 'bg-white border-slate-200 text-slate-500'
                          }`}
                        >
                          {clip.enabled ? 'On' : 'Off'}
                        </button>
                        {clip.alternates.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSwapBrollAlternate(clip.id)}
                            title="Try another stock match"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Swap
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setBrollUploadTargetId(clip.id);
                            brollUploadInputRef.current?.click();
                          }}
                          title="Replace with your own image, SVG, or video"
                          className="p-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${clip.keyword} B-roll`}
                          onClick={() => updateBrollList(activeBrollClips.filter((c) => c.id !== clip.id))}
                          className="ml-auto p-1 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Free Stock Media Browser (Images, Vectors, Videos) */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Free stock library</h3>
                <p className="text-xs text-slate-500">
                  {brollProvider
                    ? `Sources: ${brollProvider}`
                    : 'Search free images, SVG vectors, and videos to insert at the playhead.'}
                </p>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/80">
                {(
                  [
                    { id: 'all', label: 'All', Icon: Film },
                    { id: 'video', label: 'Videos', Icon: VideoIcon },
                    { id: 'image', label: 'Images', Icon: ImageIcon },
                    { id: 'vector', label: 'Vectors', Icon: Shapes },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const count =
                    id === 'all'
                      ? brollLibrary.length
                      : brollLibrary.filter((it) => it.mediaType === id).length;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setBrollLibraryFilter(id);
                        const apiType = id === 'image' ? 'photo' : id;
                        if (count === 0 && brollSearchQuery.trim()) {
                          void handleSearchFreeStock(brollSearchQuery, apiType);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                        brollLibraryFilter === id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {label}
                      {count > 0 && (
                        <span className="text-[10px] font-mono text-slate-400">{count}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSearchFreeStock();
              }}
              className="flex flex-wrap sm:flex-nowrap items-center gap-2"
            >
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={brollSearchQuery}
                  onChange={(e) => setBrollSearchQuery(e.target.value)}
                  placeholder="Search free stock (e.g. coffee, city, rocket, money)..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={isSearchingStock}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer shrink-0"
              >
                {isSearchingStock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Search free stock
              </button>
            </form>

            {isSearchingStock && brollLibrary.length === 0 ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                Loading free stock images, vectors, and videos...
              </div>
            ) : (
              (() => {
                const visibleStock = brollLibrary.filter((it) =>
                  brollLibraryFilter === 'all' ? true : it.mediaType === brollLibraryFilter
                );
                if (visibleStock.length === 0) {
                  return (
                    <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                      No {brollLibraryFilter === 'all' ? 'stock items' : `${brollLibraryFilter}s`} loaded yet. Search a keyword above to browse free stock media.
                    </div>
                  );
                }
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 max-h-[380px] overflow-y-auto pr-1 studio-scroll">
                    {visibleStock.map((item, idx) => (
                      <div
                        key={`${item.url}-${idx}`}
                        className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col group hover:border-teal-400 transition-colors"
                      >
                        <div
                          className={`relative aspect-video overflow-hidden ${
                            item.mediaType === 'vector'
                              ? 'bg-slate-100 flex items-center justify-center p-3'
                              : 'bg-slate-900'
                          }`}
                        >
                          {item.mediaType === 'video' ? (
                            <video
                              src={item.url}
                              poster={item.thumbnailUrl}
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : item.mediaType === 'vector' ? (
                            <img
                              src={item.url}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <img
                              src={item.thumbnailUrl || item.url}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          )}
                          <span
                            className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold text-white ${
                              item.mediaType === 'vector'
                                ? 'bg-indigo-600/90'
                                : item.mediaType === 'video'
                                  ? 'bg-teal-600/90'
                                  : 'bg-black/65'
                            }`}
                          >
                            {item.mediaType === 'video' ? 'VIDEO' : item.mediaType === 'vector' ? 'VECTOR' : 'IMAGE'}
                          </span>
                        </div>
                        <div className="p-2 flex-1 flex flex-col justify-between gap-1.5">
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-slate-900 truncate" title={item.title}>
                              {item.title}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">{item.source}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleInsertBrollCandidate(item)}
                            className="w-full inline-flex items-center justify-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded-md bg-slate-900 hover:bg-teal-600 text-white transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            Insert at {formatTimecode(currentPlaySec)}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()
            )}
          </div>
        </section>
      )}

      {/* AI Auto-Chapters Generator Panel */}
      {chaptersOpen && (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">AI auto-chapter generator</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Automatically splits long videos into sequential thematic highlights with ready-to-copy timestamps and one-click reel cut points.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setChaptersOpen(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>
          <FeatureHelpBanner guideId="studio_chapters" compact />

          <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 border border-slate-200/80 rounded-xl p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-900 truncate max-w-md">
                  {activeChapterSource.title}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 bg-white border border-slate-200 rounded px-1.5 py-0.5">
                  {formatYouTubeTimestamp(activeChapterSource.durationSec)}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {activeChapterSource.hasTranscript
                  ? `${activeChapterSource.transcript.split(/\s+/).length.toLocaleString()} words ready for chapter analysis`
                  : 'Import a YouTube link, upload a video, or paste a transcript first to generate chapters.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                {[
                  { value: 0, label: 'Auto' },
                  { value: 4, label: '4' },
                  { value: 6, label: '6' },
                  { value: 8, label: '8' },
                  { value: 10, label: '10' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTargetChapterCount(opt.value)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      targetChapterCount === opt.value
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {activeChapterSource.hasTranscript ? (
                <button
                  type="button"
                  disabled={isGeneratingChapters}
                  onClick={() => void handleGenerateChapters()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {isGeneratingChapters ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {isGeneratingChapters
                    ? 'Splitting video...'
                    : autoChapters.length > 0
                      ? 'Regenerate chapters'
                      : 'Generate chapters'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setChaptersOpen(false);
                    if (onOpenDownloadedVideos) {
                      onOpenDownloadedVideos();
                    } else {
                      setSourceOpen(true);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  Import &amp; Downloaded video
                </button>
              )}
            </div>
          </div>

          {(chapterError || chapterNotice) && (
            <div className="text-xs">
              {chapterError && <span className="text-red-600 font-medium">{chapterError}</span>}
              {!chapterError && chapterNotice && (
                <span className="text-blue-700 font-medium">{chapterNotice}</span>
              )}
            </div>
          )}

          {autoChapters.length > 0 && (
            <div className="space-y-4">
              {/* Proportional visual chapter timeline */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">Chapter timeline</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleBatchGenerateFromChapters()}
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      Create reels from all chapters
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyChapterTimestamps()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedChapters ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy YouTube timestamps
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoChapters([]);
                        writeStoredChapters(activeChapterSource.key, []);
                        setSelectedChapterId(null);
                        setChapterNotice('');
                      }}
                      className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="flex w-full h-3 rounded-full overflow-hidden gap-0.5 bg-slate-100">
                  {autoChapters.map((ch, idx) => {
                    const total = Math.max(1, autoChapters[autoChapters.length - 1]?.endSec || activeChapterSource.durationSec);
                    const pct = Math.max(3, ((ch.endSec - ch.startSec) / total) * 100);
                    const palette = [
                      'bg-blue-600',
                      'bg-emerald-500',
                      'bg-amber-500',
                      'bg-slate-700',
                      'bg-sky-500',
                      'bg-teal-600',
                    ];
                    const isSelected = selectedChapterId === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        title={`${formatYouTubeTimestamp(ch.startSec)} ${ch.title}`}
                        onClick={() => setSelectedChapterId(ch.id)}
                        style={{ width: `${pct}%` }}
                        className={`h-full transition-opacity cursor-pointer ${palette[idx % palette.length]} ${
                          selectedChapterId && !isSelected ? 'opacity-45 hover:opacity-80' : 'opacity-100'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Chapter cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {autoChapters.map((ch, idx) => {
                  const isSelected = selectedChapterId === ch.id;
                  return (
                    <div
                      key={ch.id}
                      onClick={() => setSelectedChapterId(ch.id)}
                      className={`rounded-xl border p-3.5 transition-colors cursor-pointer space-y-2 ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/40'
                          : 'border-slate-200/90 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[11px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded bg-slate-900 text-white shrink-0">
                            {formatYouTubeTimestamp(ch.startSec)}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                            – {formatYouTubeTimestamp(ch.endSec)}
                          </span>
                          <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                            {formatChapterDuration(ch.startSec, ch.endSec)}
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded shrink-0">
                          {ch.theme || `Part ${idx + 1}`}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 leading-snug">{ch.title}</h3>
                        {ch.summary && (
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">{ch.summary}</p>
                        )}
                      </div>

                      {ch.hookIdea && (
                        <p className="text-[11px] text-slate-500 italic border-l-2 border-blue-300 pl-2">
                          Hook: “{ch.hookIdea}”
                        </p>
                      )}

                      <div className="flex items-center justify-end pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUseChapterInImporter(ch);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          Cut into reel
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Importing Video Popup (portaled to body so it always centers cleanly in viewport) */}
      {sourceOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Import video"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSourceOpen(false);
            }}
          >
            <section
              ref={importModalRef}
              style={{
                transform: `translate3d(${importModalOffset.dx}px, ${importModalOffset.dy}px, 0)`,
              }}
              className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-white border border-slate-200/90 rounded-2xl shadow-2xl overflow-hidden"
            >
              {/* Fixed, draggable header bar — Close icon is always visible */}
              <div
                onPointerDown={handleImportModalDragDown}
                onPointerMove={handleImportModalDragMove}
                onPointerUp={handleImportModalDragUp}
                onPointerCancel={handleImportModalDragUp}
                title="Drag header to move popup"
                className="shrink-0 flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-white cursor-grab active:cursor-grabbing select-none touch-none"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                    <GripHorizontal className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-slate-900 truncate tracking-tight">
                      Import video
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      Configure reel count, duration, and script for your selected video.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="hidden md:inline text-xs text-slate-400">
                    Drag to move
                  </span>
                  <button
                    type="button"
                    aria-label="Close import video dialog"
                    title="Close (Esc)"
                    onClick={() => setSourceOpen(false)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable modal body */}
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll">
                <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x lg:divide-slate-100">
                  {/* Left Column: Selected Video & Reel Settings */}
                  <div className="lg:col-span-5 p-6 space-y-6 bg-slate-50/40">
                    {/* Selected Video Summary */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-slate-900">Selected video</h3>
                        {onOpenDownloadedVideos && (youtubeMeta || uploadedFileName) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSourceOpen(false);
                              onOpenDownloadedVideos();
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
                          >
                            Change video
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {youtubeMeta ? (
                        <div className="space-y-3">
                          <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900">
                            <img
                              src={youtubeMeta.thumbnailUrl}
                              alt={youtubeMeta.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                            <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2 text-xs text-white">
                              <span className="truncate font-medium">
                                {youtubeMeta.author || 'YouTube'}
                              </span>
                              <span className="font-mono tabular-nums text-white/95 shrink-0">
                                {formatTimecode(youtubeMeta.durationSec)}
                              </span>
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <p className="text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
                              {youtubeMeta.title}
                            </p>
                            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                              <span className="truncate">
                                YouTube reference
                                <span aria-hidden="true" className="mx-1.5">·</span>
                                <span
                                  className={
                                    youtubeMeta.transcriptSource === 'captions'
                                      ? 'text-emerald-700 font-medium'
                                      : 'text-amber-700 font-medium'
                                  }
                                >
                                  {youtubeMeta.transcriptSource === 'captions'
                                    ? `Captions (${youtubeMeta.captionLanguage || 'en'})`
                                    : youtubeMeta.transcriptSource === 'description'
                                      ? 'Description loaded'
                                      : youtubeMeta.transcriptSource === 'url_context'
                                        ? 'Summary loaded'
                                        : 'Add transcript notes'}
                                </span>
                              </span>
                              {youtubeMeta.canonicalUrl.startsWith('https://www.youtube.com/watch?v=') && (
                                <a
                                  href={youtubeMeta.canonicalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium shrink-0 whitespace-nowrap"
                                >
                                  Open
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => void handleCreateSingleYouTubeReel()}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 rounded-lg disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Film className="w-3.5 h-3.5" />
                            {isGenerating ? 'Creating reel...' : 'Create single reel from link'}
                          </button>
                        </div>
                      ) : uploadedFileName ? (
                        <div className="space-y-3">
                          <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center">
                            {uploadedVideoUrl && !uploadedSourceIsAudio ? (
                              <video
                                src={uploadedVideoUrl}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-full h-full object-cover"
                              />
                            ) : sourceThumbnailUrl && !uploadedSourceIsAudio ? (
                              <img
                                src={sourceThumbnailUrl}
                                alt={uploadedFileName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-2 text-slate-300 px-4 text-center">
                                {uploadedSourceIsAudio ? (
                                  <FileAudio className="w-8 h-8 text-blue-400" />
                                ) : (
                                  <Film className="w-8 h-8 text-slate-400" />
                                )}
                                <span className="text-xs font-medium text-slate-200 truncate max-w-full">
                                  {uploadedSourceIsAudio ? 'Audio source loaded' : 'Local video loaded'}
                                </span>
                              </div>
                            )}
                            <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                            <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2 text-xs text-white">
                              <span className="truncate font-medium">
                                {uploadedSourceIsAudio ? 'Audio file' : 'Local video'}
                              </span>
                              <span className="font-mono tabular-nums text-white/95 shrink-0">
                                {formatTimecode(sourceDuration)}
                              </span>
                            </div>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 truncate" title={uploadedFileName}>
                            {uploadedFileName}
                          </p>

                          {uploadedSourceIsAudio && (
                            <div className="pt-2 border-t border-slate-200/80 space-y-2.5">
                              <input
                                ref={bgVisualInputRef}
                                type="file"
                                accept="image/*,video/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  if (!file) return;
                                  const isImg =
                                    file.type.startsWith('image/') ||
                                    /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
                                  const isVid =
                                    file.type.startsWith('video/') ||
                                    /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.name);
                                  if (!isImg && !isVid) {
                                    setStudioError('Choose an image (JPG, PNG, WebP) or video (MP4, MOV, WebM) file.');
                                    return;
                                  }
                                  setStudioError('');
                                  bgVisualFileRef.current = file;
                                  setBgVisualUrl(URL.createObjectURL(file));
                                  setBgVisualType(isImg ? 'image' : 'video');
                                  setBgVisualName(file.name);
                                }}
                              />
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                                  <Music2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                  Backdrop visual for audio
                                </span>
                                {bgVisualUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      bgVisualFileRef.current = null;
                                      setBgVisualUrl('');
                                      setBgVisualType(null);
                                      setBgVisualName('');
                                    }}
                                    className="text-xs font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                              {bgVisualUrl && bgVisualType ? (
                                <div className="flex items-center gap-3">
                                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-900 shrink-0">
                                    {bgVisualType === 'image' ? (
                                      <img src={bgVisualUrl} alt={bgVisualName} className="w-full h-full object-cover" />
                                    ) : (
                                      <video src={bgVisualUrl} muted playsInline className="w-full h-full object-cover" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium text-slate-900 truncate">{bgVisualName}</p>
                                    <p className="text-xs text-slate-500 capitalize">
                                      {bgVisualType} backdrop ready
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => bgVisualInputRef.current?.click()}
                                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer shrink-0 whitespace-nowrap"
                                  >
                                    Change
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => bgVisualInputRef.current?.click()}
                                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50/70 border border-dashed border-blue-300 hover:bg-blue-50 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                                >
                                  <ImagePlus className="w-3.5 h-3.5" />
                                  Add background image or video
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-7 text-center space-y-3">
                          <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                            <FolderOpen className="w-5 h-5" />
                          </div>
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-slate-900">No video selected yet</p>
                            <p className="text-xs text-slate-500 leading-relaxed">
                              Pick a video from Import &amp; Downloaded video, or paste your script on the right to generate reels.
                            </p>
                          </div>
                          {onOpenDownloadedVideos && (
                            <button
                              type="button"
                              onClick={() => {
                                setSourceOpen(false);
                                onOpenDownloadedVideos();
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              Go to Import &amp; Downloaded video
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Reel Generation Settings */}
                    <div className="pt-5 border-t border-slate-200/80 space-y-4">
                      <h3 className="text-xs font-semibold text-slate-900">Reel settings</h3>

                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          <span className="text-xs font-medium text-slate-600">Video length (sec)</span>
                          <input
                            type="number"
                            min={30}
                            max={14400}
                            value={sourceDuration}
                            onChange={(e) => setSourceDuration(clampNumber(Number(e.target.value), 30, 14400))}
                            className="mt-1.5 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                          />
                        </label>

                        <label className="block">
                          <span className="text-xs font-medium text-slate-600">Start time</span>
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <input
                              type="text"
                              aria-label="Reel start time"
                              value={targetStartDraft}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setTargetStartDraft(raw);
                                const parsed = parseTimecodeToSeconds(raw);
                                if (parsed !== null) {
                                  const maxStart = sourceDuration > 5 ? Math.max(0, Math.floor(sourceDuration - 5)) : 86395;
                                  setTargetStartSec(clampNumber(parsed, 0, maxStart));
                                }
                              }}
                              onBlur={() => {
                                const parsed = parseTimecodeToSeconds(targetStartDraft);
                                applyTargetStartSec(parsed !== null ? parsed : targetStartSec);
                              }}
                              placeholder="00:00"
                              className="flex-1 min-w-0 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                            />
                            <button
                              type="button"
                              title="Reset start time to 00:00"
                              onClick={() => applyTargetStartSec(0)}
                              className="p-2 text-slate-500 hover:text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer shrink-0 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </label>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-600">Reels to create (1–20)</span>
                          <span className="text-xs font-mono tabular-nums text-blue-600 font-semibold">
                            {targetReelCount}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {[3, 5, 8, 12].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setTargetReelCount(preset)}
                              className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                                targetReelCount === preset
                                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                          <input
                            type="number"
                            aria-label="Custom reel count"
                            min={1}
                            max={20}
                            value={targetReelCount}
                            onChange={(e) => setTargetReelCount(clampNumber(Math.round(Number(e.target.value) || 1), 1, 20))}
                            className="w-16 px-2 py-2 text-xs font-mono tabular-nums text-center border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            Reel duration (5–120s)
                          </span>
                          <span className="text-xs font-mono tabular-nums text-blue-600 font-semibold">
                            {targetReelDurationSec}s
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {REEL_DURATION_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => applyTargetReelDuration(preset)}
                              className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                                targetReelDurationSec === preset
                                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                              }`}
                            >
                              {preset}s
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 pt-0.5">
                          <input
                            type="number"
                            aria-label="Custom reel duration in seconds"
                            min={5}
                            max={120}
                            value={customDurationDraft}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setCustomDurationDraft(raw);
                              const parsed = Number(raw);
                              if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 120) {
                                setTargetReelDurationSec(Math.round(parsed));
                              }
                            }}
                            onBlur={() => applyTargetReelDuration(Number(customDurationDraft) || targetReelDurationSec)}
                            placeholder="Custom sec"
                            className="w-28 px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                          />
                          <span className="text-xs text-slate-500 whitespace-nowrap">custom seconds</span>
                        </div>
                      </div>

                      <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoAnalyzeOnUpload}
                          onChange={(e) => setAutoAnalyzeOnUpload(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-blue-600 rounded shrink-0"
                        />
                        <span className="text-xs text-slate-600 leading-relaxed">
                          Automatically pick the highest-engagement moments when generating reels.
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* Right Column: Title & Transcript Editor */}
                  <div className="lg:col-span-7 p-6 flex flex-col gap-5">
                    <FeatureHelpBanner guideId="studio_importer" compact />

                    {!studioError && studioNotice && (
                      <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-3.5 py-2.5 text-xs text-blue-800 flex items-start gap-2">
                        <Check className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{studioNotice}</span>
                      </div>
                    )}

                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-700">Source video title</span>
                      <input
                        type="text"
                        value={sourceTitle}
                        onChange={(e) => setSourceTitle(e.target.value)}
                        placeholder="e.g., Founder Q&A: Scaling Product Teams Without Burnout"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </label>

                    <div className="flex-1 flex flex-col space-y-1.5 min-h-[240px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          Transcript or script notes
                          {isFetchingYoutube
                            ? ' · Fetching captions...'
                            : isTranscribing
                              ? ' · Transcribing speech...'
                              : isGenerating
                                ? ' · Selecting best moments...'
                                : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setYoutubeMeta(null);
                            setSourceThumbnailUrl('');
                            setSourceTitle('How Small Creative Teams Win With Editorial Cadence');
                            setSourceTranscript(
                              'Every creator thinks they need to film every single day to stay visible. In reality, publishing rushed clips hurts retention faster than taking a quiet week. When we record one thoughtful 20-minute session per week, pull six crisp insights, and burn clean captions into each vertical cut, our watch rate jumps from 38% to 72%. The real secret is opening with the sharpest opinion in the first two seconds, cutting every throat-clearing pause, and ending with a single clear takeaway your viewers want to save and share.'
                            );
                            setSourceDuration(1200);
                          }}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
                        >
                          Fill sample
                        </button>
                      </div>
                      <textarea
                        rows={10}
                        value={sourceTranscript}
                        onChange={(e) => setSourceTranscript(e.target.value)}
                        placeholder="Review extracted captions or paste your transcript notes here to guide reel selection and burned-in captions..."
                        className="flex-1 min-h-[220px] w-full px-3.5 py-3 text-sm leading-relaxed border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 resize-y focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                      <div className="flex items-center justify-between text-xs text-slate-500 pt-0.5 tabular-nums">
                        <span>
                          {sourceTranscript.trim()
                            ? `${sourceTranscript.trim().split(/\s+/).length} words`
                            : '0 words'}
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          {sourceTranscript.length} characters
                        </span>
                        <span>Used to extract hooks &amp; captions</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Pinned footer bar — primary Generate action always reachable */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50/90">
                <div className="text-xs min-w-0">
                  {studioError ? (
                    <span className="text-red-600 font-medium">{studioError}</span>
                  ) : (
                    <span className="text-slate-600 tabular-nums">
                      {targetReelCount} reels
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      {targetReelDurationSec}s each
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      Starts at {formatTimecode(targetStartSec)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSourceOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating || isTranscribing || isFetchingYoutube}
                    onClick={handleGenerateReels}
                    className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors shadow-xs"
                  >
                    <Wand2 className="w-4 h-4" />
                    {isGenerating ? 'Analyzing best parts...' : `Generate ${targetReelCount} reels`}
                  </button>
                </div>
              </div>
            </section>
          </div>,
          document.body
        )}

      {/* Reel Variations Builder Panel */}
      {variationsOpen && (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Create reel variations</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Analyze the selected reel or your uploaded video to generate distinct hooks, pacing, and platform cuts for more views and likes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setVariationsOpen(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>
          <FeatureHelpBanner guideId="studio_variations" compact />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-2">Analyze source</span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setVariationSource('reel')}
                    className={`py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      variationSource === 'reel' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Selected reel
                  </button>
                  <button
                    type="button"
                    onClick={() => setVariationSource('video')}
                    className={`py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      variationSource === 'video' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Uploaded video
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 truncate">
                  {variationSource === 'reel'
                    ? activeReel
                      ? `Source: ${activeReel.title}`
                      : 'No reel selected'
                    : sourceTranscript.trim().length >= 15
                      ? `Source: ${sourceTitle || uploadedFileName || 'Uploaded video transcript'}`
                      : projects[0]?.transcript
                        ? `Source: ${projects[0].title}`
                        : 'Upload a video or paste transcript first'}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-700">Variations count (1–12)</span>
                  <span className="text-[11px] font-mono tabular-nums text-blue-600 font-semibold">
                    {variationCount} cuts
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[2, 3, 5, 8].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setVariationCount(n)}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-md border cursor-pointer transition-colors ${
                        variationCount === n
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  <input
                    type="number"
                    aria-label="Custom variation count"
                    min={1}
                    max={12}
                    value={variationCount}
                    onChange={(e) => setVariationCount(clampNumber(Math.round(Number(e.target.value) || 1), 1, 12))}
                    className="w-16 px-2 py-1.5 text-xs font-mono tabular-nums text-center border border-slate-200 rounded-md bg-white text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-2">Creative focus</span>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {VARIATION_ANGLES.map((angle) => (
                    <button
                      key={angle.label}
                      type="button"
                      onClick={() => setVariationGoal(angle.prompt)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        variationGoal === angle.prompt
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {angle.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={variationGoal}
                  onChange={(e) => setVariationGoal(e.target.value.slice(0, 300))}
                  placeholder="Describe the angle, hook style, or target audience..."
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs">
                  {variationError && <span className="text-red-600 font-medium">{variationError}</span>}
                  {!variationError && variationNotice && (
                    <span className="text-emerald-700 font-medium">{variationNotice}</span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isCreatingVariations}
                  onClick={() => void handleCreateVariations()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  {isCreatingVariations ? 'Creating variations...' : `Generate ${variationCount} variations`}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* No-Code AI Editor Bar */}
      {activeReel && (
        <section className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] focus-within:border-blue-400 focus-within:ring-4 focus-within:ring-blue-500/[0.08] transition-all space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunAiEditor();
            }}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2.5"
          >
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <input
              type="text"
              value={aiCommand}
              onChange={(e) => setAiCommand(e.target.value)}
              placeholder="Ask AI editor — e.g., “Tighten hook, remove filler words, add bounce captions”"
              className="flex-1 min-w-[200px] text-sm bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isAiEditing}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {isAiEditing ? 'Editing...' : 'Apply edit'}
            </button>
            <button
              type="button"
              disabled={isAiEditing}
              onClick={() => void handleRunAiEditor('Auto-polish this reel for maximum watch retention, clean captions, energetic animation, and studio voice audio.')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              Auto-polish
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pl-10">
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_AI_PROMPTS.map((chip, idx) => (
                <React.Fragment key={chip}>
                  {idx > 0 && <span aria-hidden="true" className="text-slate-300">·</span>}
                  <button
                    type="button"
                    disabled={isAiEditing}
                    onClick={() => void handleRunAiEditor(chip)}
                    className="text-slate-500 hover:text-blue-600 transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                </React.Fragment>
              ))}
            </div>
            {(aiEditError || aiEditSummary) && (
              <div className="flex items-center gap-2">
                <span className={aiEditError ? 'text-red-600 font-medium' : 'text-blue-700 font-medium'}>
                  {aiEditError || aiEditSummary}
                </span>
                {undoSnapshot && !aiEditError && (
                  <button
                    type="button"
                    onClick={() => void handleUndoAiEdit()}
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-semibold cursor-pointer"
                  >
                    <Undo2 className="w-3 h-3" />
                    Undo
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Main 3-Column Studio Workspace */}
      {!activeReel ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
          <Scissors className="w-8 h-8 text-slate-400 mx-auto" />
          <div>
            <h2 className="text-lg font-semibold text-slate-900">No reels yet</h2>
            <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
              Open Import &amp; Downloaded video to add a YouTube link or upload a video, then click &ldquo;Open in studio&rdquo; to create reels.
            </p>
          </div>
          {onOpenDownloadedVideos && (
            <button
              type="button"
              onClick={onOpenDownloadedVideos}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-4 h-4" />
              Go to Import &amp; Downloaded video
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Hidden quick-upload inputs for left drawer */}
          <input
            ref={quickVideoInputRef}
            type="file"
            multiple
            accept="video/*,image/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void handleAddTimelineMediaFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={quickAudioInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void handleAddTimelineMediaFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left: Slim Tool Rail + Contextual Drawer (Clips / Edit / Resize / Media) */}
          <aside className="xl:col-span-3 flex gap-2 min-w-0">
            {/* Slim Vertical Tool Rail */}
            <div className="w-[58px] shrink-0 rounded-2xl bg-white border border-slate-200/90 p-1.5 flex flex-col items-center gap-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              {(
                [
                  { id: 'clips', label: 'Clips', Icon: Film },
                  { id: 'edit', label: 'Edit', Icon: SlidersHorizontal },
                  { id: 'resize', label: 'Resize', Icon: Maximize2 },
                  { id: 'media', label: 'Media', Icon: FolderOpen },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = studioTool === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStudioTool(id)}
                    className={`w-full py-2.5 rounded-xl flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Contextual Tool Drawer */}
            <div className="flex-1 min-w-0 space-y-2.5">
              {studioTool === 'edit' && (
                <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Edit canvas</h2>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {customCssAspectRatio ? `${customWidth} × ${customHeight}${customUnit}` : activeReel.captionStyle.aspectRatio || '9:16'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setStudioTool('resize')}
                      className="p-3 rounded-xl bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/70 text-left space-y-1.5 cursor-pointer transition-colors"
                    >
                      <Maximize2 className="w-4 h-4 text-emerald-700" />
                      <span className="block text-[11px] font-semibold text-emerald-950">Resize</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('style')}
                      className="p-3 rounded-xl bg-indigo-50 hover:bg-indigo-100/80 border border-indigo-200/70 text-left space-y-1.5 cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-4 h-4 text-indigo-700" />
                      <span className="block text-[11px] font-semibold text-indigo-950">Animate text</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => quickVideoInputRef.current?.click()}
                      className="p-3 rounded-xl bg-sky-50 hover:bg-sky-100/80 border border-sky-200/70 text-left space-y-1.5 cursor-pointer transition-colors"
                    >
                      <Upload className="w-4 h-4 text-sky-700" />
                      <span className="block text-[11px] font-semibold text-sky-950">Quick replace</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('audio')}
                      className="p-3 rounded-xl bg-amber-50 hover:bg-amber-100/80 border border-amber-200/70 text-left space-y-1.5 cursor-pointer transition-colors"
                    >
                      <Languages className="w-4 h-4 text-amber-700" />
                      <span className="block text-[11px] font-semibold text-amber-950">Translate &amp; dub</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddBlankScene()}
                    className="w-full py-2 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add blank scene to timeline
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('reframe')}
                    className="w-full py-2 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    Crop &amp; reframe clip
                  </button>
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <ColorPanel
                      label="Background color"
                      value={timelineSeq.backgroundColor || '#0F172A'}
                      presets={[...SCENE_COLOR_SWATCHES]}
                      onChange={handleSetCanvasBackgroundColor}
                    />
                  </div>
                </div>
              )}

              {studioTool === 'resize' && (
                <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Resize canvas</h2>
                    <p className="text-[11px] text-slate-500 mt-0.5">Custom dimensions or platform presets</p>
                  </div>
                  <div className="space-y-2">
                    <span className="block text-[11px] font-semibold text-slate-700">Custom size</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="block">
                        <span className="block text-[10px] text-slate-500 mb-0.5">Width</span>
                        <input
                          type="number"
                          min={100}
                          max={4096}
                          value={customWidth}
                          onChange={(e) => {
                            const nextW = Math.max(1, Number(e.target.value) || 1);
                            if (lockAspect && customWidth > 0) {
                              setCustomHeight(Math.round((nextW / customWidth) * customHeight));
                            }
                            setCustomWidth(nextW);
                          }}
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-slate-500 mb-0.5">Height</span>
                        <input
                          type="number"
                          min={100}
                          max={4096}
                          value={customHeight}
                          onChange={(e) => {
                            const nextH = Math.max(1, Number(e.target.value) || 1);
                            if (lockAspect && customHeight > 0) {
                              setCustomWidth(Math.round((nextH / customHeight) * customWidth));
                            }
                            setCustomHeight(nextH);
                          }}
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10px] text-slate-500 mb-0.5">Unit</span>
                        <select
                          value={customUnit}
                          onChange={(e) => setCustomUnit(e.target.value as 'px' | 'in' | 'cm')}
                          className="w-full px-1.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="px">px</option>
                          <option value="in">in</option>
                          <option value="cm">cm</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => setLockAspect((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {lockAspect ? <Lock className="w-3.5 h-3.5 text-blue-600" /> : <Unlock className="w-3.5 h-3.5" />}
                        {lockAspect ? 'Aspect locked' : 'Unlocked'}
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyCustomCanvasSize}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 cursor-pointer"
                      >
                        Apply size
                      </button>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">Social platforms</span>
                      <span className="text-[10px] text-slate-400">Select a platform</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SOCIAL_RESIZE_SPECS.map((spec) => {
                        const isActive = selectedResizePlatform === spec.platform;
                        return (
                          <button
                            key={spec.platform}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => {
                              setSelectedResizePlatform(spec.platform);
                              setSelectedResizePresetId(null);
                            }}
                            className={`flex items-center gap-2 px-2 py-2 rounded-xl border text-left cursor-pointer transition-all ${
                              isActive
                                ? 'border-blue-600 bg-blue-50/80 ring-1 ring-blue-500/30 shadow-xs'
                                : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-white'
                            }`}
                          >
                            <span
                              style={{ background: spec.brandBg, color: spec.brandFg }}
                              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 shadow-xs"
                            >
                              <SocialPlatformLogo platform={spec.platform} className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <span className="block text-[11px] font-semibold text-slate-900 truncate">
                                {spec.name}
                              </span>
                              <span className="block text-[9.5px] text-slate-500 truncate">
                                {spec.presets.length} sizes
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {(() => {
                      const activeSpec =
                        SOCIAL_RESIZE_SPECS.find((s) => s.platform === selectedResizePlatform) ||
                        SOCIAL_RESIZE_SPECS[0];
                      return (
                        <div className="pt-2 border-t border-slate-100 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                style={{ background: activeSpec.brandBg, color: activeSpec.brandFg }}
                                className="w-4.5 h-4.5 rounded flex items-center justify-center shrink-0"
                              >
                                <SocialPlatformLogo platform={activeSpec.platform} className="w-3 h-3" />
                              </span>
                              <span className="text-[11px] font-bold text-slate-800 truncate">
                                {activeSpec.name} sizes
                              </span>
                            </div>
                            <span className="text-[9.5px] font-mono text-slate-400 shrink-0">
                              16:9 · 1:1 · 4:5 · 2:3 · 9:16
                            </span>
                          </div>
                          <div className="space-y-1.5 max-h-[280px] overflow-y-auto studio-scroll pr-0.5">
                            {activeSpec.presets.map((preset) => {
                              const isSelected =
                                selectedResizePresetId === preset.id ||
                                (selectedResizePresetId === null &&
                                  !customCssAspectRatio &&
                                  preset.ratioLabel === (activeReel.captionStyle.aspectRatio || '9:16') &&
                                  customWidth === preset.width &&
                                  customHeight === preset.height);
                              const isExactStandardRatio = ['9:16', '4:5', '1:1', '16:9'].includes(preset.ratioLabel);
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedResizePresetId(preset.id);
                                    setCustomWidth(preset.width);
                                    setCustomHeight(preset.height);
                                    setCustomUnit('px');
                                    setCustomCssAspectRatio(
                                      isExactStandardRatio ? null : `${preset.width} / ${preset.height}`
                                    );
                                    handleStyleChange({ aspectRatio: preset.aspectRatio });
                                    notify(`Resized to ${activeSpec.name} ${preset.label} (${preset.ratioLabel})`);
                                  }}
                                  className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'border-blue-600 bg-blue-50/75 shadow-xs'
                                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                                  }`}
                                >
                                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                                    <div
                                      className={`rounded-[3px] border-2 ${getRatioWireframeClass(preset.width, preset.height)} ${
                                        isSelected ? 'border-blue-600 bg-blue-100/70' : 'border-slate-400 bg-white'
                                      }`}
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="text-[11px] font-semibold text-slate-900 truncate">
                                        {preset.label}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold shrink-0 ${
                                          isSelected
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-100 text-slate-700'
                                        }`}
                                      >
                                        {preset.ratioLabel}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-1 mt-0.5 text-[9.5px] text-slate-500">
                                      <span className="truncate">{preset.note}</span>
                                      <span className="font-mono tabular-nums shrink-0">
                                        {preset.width}×{preset.height}
                                      </span>
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Text alignment, screen position & multiline editor (highlighted for 16:9 widescreen) */}
                  {(() => {
                    const isWidescreen =
                      (activeReel.captionStyle.aspectRatio || '9:16') === '16:9' ||
                      customWidth / Math.max(1, customHeight) > 1.35;
                    const capX = Math.round(activeReel.captionStyle.horizontalOffset ?? 50);
                    const capY = Math.round(activeReel.captionStyle.verticalOffset ?? 76);
                    const capW = Math.round(
                      activeReel.captionStyle.maxWidthPct ?? (isWidescreen ? 80 : 88)
                    );
                    const activeIdx =
                      selectedCaptionIdx !== null &&
                      selectedCaptionIdx >= 0 &&
                      selectedCaptionIdx < activeReel.captions.length
                        ? selectedCaptionIdx
                        : 0;
                    const activeSeg = activeReel.captions[activeIdx] ?? null;

                    return (
                      <div
                        className={`pt-3 border-t space-y-2.5 ${
                          isWidescreen ? 'border-blue-200' : 'border-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                            <Type className="w-3.5 h-3.5 text-blue-600" />
                            Text layout &amp; position
                          </span>
                          {isWidescreen && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[9.5px] font-semibold text-blue-700">
                              16:9 ready
                            </span>
                          )}
                        </div>

                        <p className="text-[10px] text-slate-500">
                          Move text left/right on screen or drag it directly on the preview.
                        </p>

                        {/* Screen position presets */}
                        <div className="space-y-1">
                          <span className="block text-[10px] font-semibold text-slate-600">Screen position</span>
                          <div className="grid grid-cols-3 gap-1">
                            {[
                              {
                                label: 'Left',
                                x: 24,
                                align: 'left' as CaptionAlignment,
                                width: isWidescreen ? 42 : 72,
                              },
                              {
                                label: 'Center',
                                x: 50,
                                align: 'center' as CaptionAlignment,
                                width: isWidescreen ? 76 : 88,
                              },
                              {
                                label: 'Right',
                                x: 76,
                                align: 'right' as CaptionAlignment,
                                width: isWidescreen ? 42 : 72,
                              },
                            ].map((pos) => {
                              const active =
                                Math.abs(capX - pos.x) <= 6 &&
                                activeReel.captionStyle.alignment === pos.align;
                              return (
                                <button
                                  key={pos.label}
                                  type="button"
                                  onClick={() =>
                                    handleStyleChange({
                                      horizontalOffset: pos.x,
                                      alignment: pos.align,
                                      maxWidthPct: pos.width,
                                    })
                                  }
                                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                                    active
                                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                  }`}
                                >
                                  {pos.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Fine X / Y / Width sliders */}
                        <div className="space-y-2">
                          <label className="block">
                            <div className="flex items-center justify-between text-[10px] text-slate-600 mb-0.5">
                              <span>Horizontal (Left ↔ Right)</span>
                              <span className="font-mono tabular-nums">{capX}%</span>
                            </div>
                            <input
                              type="range"
                              min={8}
                              max={92}
                              value={capX}
                              onChange={(e) =>
                                handleStyleChange({ horizontalOffset: Number(e.target.value) })
                              }
                              className="w-full"
                            />
                          </label>
                          <label className="block">
                            <div className="flex items-center justify-between text-[10px] text-slate-600 mb-0.5">
                              <span>Vertical (Top ↕ Bottom)</span>
                              <span className="font-mono tabular-nums">{capY}%</span>
                            </div>
                            <input
                              type="range"
                              min={8}
                              max={92}
                              value={capY}
                              onChange={(e) =>
                                handleStyleChange({ verticalOffset: Number(e.target.value) })
                              }
                              className="w-full"
                            />
                          </label>
                          <label className="block">
                            <div className="flex items-center justify-between text-[10px] text-slate-600 mb-0.5">
                              <span>Text box width</span>
                              <span className="font-mono tabular-nums">{capW}%</span>
                            </div>
                            <input
                              type="range"
                              min={28}
                              max={94}
                              value={capW}
                              onChange={(e) =>
                                handleStyleChange({ maxWidthPct: Number(e.target.value) })
                              }
                              className="w-full"
                            />
                          </label>
                        </div>

                        {/* Text alignment buttons */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold text-slate-600">Text align</span>
                          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                            {(
                              [
                                { id: 'left', Icon: AlignLeft },
                                { id: 'center', Icon: AlignCenter },
                                { id: 'right', Icon: AlignRight },
                              ] as Array<{ id: CaptionAlignment; Icon: React.ComponentType<{ className?: string }> }>
                            ).map(({ id, Icon }) => (
                              <button
                                key={id}
                                type="button"
                                aria-label={`Align text ${id}`}
                                onClick={() => handleStyleChange({ alignment: id })}
                                className={`p-1.5 rounded-md cursor-pointer ${
                                  activeReel.captionStyle.alignment === id
                                    ? 'bg-white text-blue-700 shadow-xs'
                                    : 'text-slate-500 hover:text-slate-900'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Multiline text editor */}
                        <div className="space-y-1.5 pt-1 border-t border-slate-100">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-semibold text-slate-700">Multiline text</span>
                            {activeReel.captions.length > 1 && (
                              <select
                                aria-label="Select caption line"
                                value={activeIdx}
                                onChange={(e) => setSelectedCaptionIdx(Number(e.target.value))}
                                className="px-1.5 py-0.5 text-[10px] border border-slate-200 rounded bg-white text-slate-700 cursor-pointer"
                              >
                                {activeReel.captions.map((_, i) => (
                                  <option key={i} value={i}>
                                    Line #{i + 1}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          {activeSeg ? (
                            <textarea
                              rows={3}
                              aria-label="Multiline caption text"
                              value={activeSeg.text}
                              placeholder="Type caption text (press Enter for new line)..."
                              onChange={(e) =>
                                handleCaptionEdit(activeIdx, { text: e.target.value })
                              }
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 resize-y leading-snug focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={handleAddCaptionLine}
                              className="w-full py-2 rounded-lg border border-dashed border-slate-300 text-[11px] font-semibold text-blue-600 hover:bg-blue-50/50 cursor-pointer"
                            >
                              + Add caption text
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {studioTool === 'media' && (
                <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Add media</h2>
                    <p className="text-[11px] text-slate-500 mt-0.5">Drop files straight onto the timeline below</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => quickVideoInputRef.current?.click()}
                    className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-left cursor-pointer transition-colors"
                  >
                    <Upload className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <span className="block text-xs font-semibold text-slate-900">Upload video or image</span>
                      <span className="block text-[10.5px] text-slate-500">MP4, MOV, WebM, PNG, JPG</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => quickAudioInputRef.current?.click()}
                    className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-left cursor-pointer transition-colors"
                  >
                    <Music2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <span className="block text-xs font-semibold text-slate-900">Add audio track</span>
                      <span className="block text-[10.5px] text-slate-500">MP3, WAV, M4A, OGG</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBlankScene()}
                    className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-left cursor-pointer transition-colors"
                  >
                    <Square className="w-4 h-4 text-indigo-600 shrink-0" />
                    <div>
                      <span className="block text-xs font-semibold text-slate-900">Add blank scene</span>
                      <span className="block text-[10.5px] text-slate-500">Color title block</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRightTab('captions');
                      void handleFindBroll();
                    }}
                    className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-left cursor-pointer transition-colors"
                  >
                    <Search className="w-4 h-4 text-sky-600 shrink-0" />
                    <div>
                      <span className="block text-xs font-semibold text-slate-900">Free stock library</span>
                      <span className="block text-[10.5px] text-slate-500">Photos, vectors &amp; videos</span>
                    </div>
                  </button>
                  <p className="text-[10.5px] text-slate-500 pt-1">
                    {timelineSeq.videoClips.length} scenes · {timelineSeq.audioClips.length} audio clips on timeline
                  </p>
                </div>
              )}

              {studioTool === 'clips' && (
                <>
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-slate-600">Clips ({reels.length})</span>
              <div className="flex items-center gap-3">
                {!selectMode ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectMode(true);
                        setConfirmBulkDelete(false);
                      }}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Select
                    </button>
                    <button
                      type="button"
                      onClick={onOpenCalendar}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      Calendar
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      {selectedIds.size === reels.length ? 'Clear all' : 'Select all'}
                    </button>
                    <button
                      type="button"
                      onClick={exitSelectMode}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>

            {selectMode && (
              <div className="space-y-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-slate-700 tabular-nums">
                    {selectedIds.size} selected
                  </span>
                  {selectedIds.size > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBatchExporting}
                        onClick={() => void handleBatchExportSelected()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {isBatchExporting ? 'Exporting...' : 'Export'}
                      </button>
                      {confirmBulkDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleConfirmBulkDelete()}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmBulkDelete(false)}
                            className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            No
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmBulkDelete(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {batchExportStatus && (
                  <p className="text-[11px] font-medium text-blue-700 truncate">{batchExportStatus}</p>
                )}
              </div>
            )}

            <div className="space-y-2.5 max-h-[680px] overflow-y-auto studio-scroll pr-1">
              {reels.map((clip) => {
                const isActive = clip.id === activeReel.id;
                const isChecked = selectedIds.has(clip.id);
                const isEditingDur = editingDurationReelId === clip.id;
                const statusInfo = STATUS_META[clip.status];
                return (
                  <div
                    key={clip.id}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      selectMode ? toggleSelectReel(clip.id) : onSelectReel(clip.id)
                    }
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (selectMode) toggleSelectReel(clip.id);
                        else onSelectReel(clip.id);
                      }
                    }}
                    className={`w-full text-left flex flex-col gap-2 p-2.5 rounded-xl border transition-all duration-150 cursor-pointer group ${
                      selectMode && isChecked
                        ? 'bg-red-50/60 border-red-400'
                        : isActive && !selectMode
                          ? 'bg-slate-900 border-slate-900 text-white shadow-[0_8px_20px_-8px_rgba(15,23,42,0.45)]'
                          : 'bg-white border-slate-200/90 hover:border-slate-300 hover:shadow-xs'
                    }`}
                  >
                    <div className="flex gap-3">
                      {selectMode && (
                        <div className="flex items-center shrink-0">
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center ${
                              isChecked
                                ? 'bg-red-600 border-red-600 text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3" />}
                          </span>
                        </div>
                      )}
                      <div className="relative w-14 h-[84px] rounded-lg overflow-hidden shrink-0 bg-slate-950">
                        <img
                          src={clip.thumbnailUrl}
                          alt={clip.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-[10px] font-mono tabular-nums text-white leading-none">
                          {formatTimecode(clip.durationSec)}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
                        <p
                          className={`text-[13.5px] font-semibold line-clamp-2 leading-snug ${
                            isActive && !selectMode ? 'text-white' : 'text-slate-900'
                          }`}
                        >
                          {clip.title}
                        </p>
                        <div
                          className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs mt-1 ${
                            isActive && !selectMode ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          <span className={isActive && !selectMode ? 'text-blue-300 font-medium' : statusInfo.textClass}>
                            {statusInfo.label.split(' ')[0]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{clip.captionStyle.aspectRatio || '9:16'}</span>
                          {!selectMode && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                title="Edit start time and duration"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isEditingDur) {
                                    setEditingDurationReelId(null);
                                  } else {
                                    setEditingDurationReelId(clip.id);
                                    setEditingDurationValue(String(Math.round(clip.durationSec || 30)));
                                    setEditingStartValue(formatTimecode(clip.startSec || 0));
                                  }
                                }}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold tabular-nums cursor-pointer transition-colors ${
                                  isActive
                                    ? isEditingDur
                                      ? 'bg-blue-500 text-white'
                                      : 'bg-white/10 text-blue-200 hover:bg-white/20'
                                    : isEditingDur
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                                }`}
                              >
                                <Clock className="w-2.5 h-2.5" />
                                {clip.startSec > 0
                                  ? `${formatTimecode(clip.startSec)} · ${Math.round(clip.durationSec)}s`
                                  : `${Math.round(clip.durationSec)}s`}
                              </button>
                            </>
                          )}
                          {engagementInsights[clip.id]?.label && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`truncate ${
                                  isActive && !selectMode ? 'text-amber-300' : 'text-amber-700'
                                }`}
                              >
                                {engagementInsights[clip.id].label}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Inline start time & duration editor right inside the generated reel card */}
                    {isEditingDur && !selectMode && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={`pt-2 border-t space-y-2 ${
                          isActive ? 'border-white/15' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[11px] font-medium shrink-0 w-9 ${isActive ? 'text-slate-300' : 'text-slate-600'}`}>
                            Start
                          </span>
                          <input
                            type="text"
                            aria-label={`Start time for ${clip.title}`}
                            value={editingStartValue}
                            onChange={(e) => setEditingStartValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const parsedStart = parseTimecodeToSeconds(editingStartValue);
                                handleUpdateReelTiming(
                                  clip,
                                  parsedStart !== null ? parsedStart : clip.startSec || 0,
                                  Number(editingDurationValue) || clip.durationSec
                                );
                              } else if (e.key === 'Escape') {
                                setEditingDurationReelId(null);
                              }
                            }}
                            placeholder="00:00"
                            className={`flex-1 min-w-0 px-2 py-1 text-xs font-mono tabular-nums rounded-md border ${
                              isActive
                                ? 'bg-slate-800 border-white/20 text-white placeholder:text-slate-400'
                                : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setEditingStartValue('00:00')}
                            className={`px-2 py-1 text-[10px] font-medium rounded-md border cursor-pointer shrink-0 ${
                              isActive
                                ? 'bg-white/10 border-white/15 text-slate-200 hover:bg-white/20'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            00:00
                          </button>
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {REEL_DURATION_PRESETS.map((preset) => {
                            const selected = Math.round(clip.durationSec) === preset;
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => {
                                  const parsedStart = parseTimecodeToSeconds(editingStartValue);
                                  handleUpdateReelTiming(
                                    clip,
                                    parsedStart !== null ? parsedStart : clip.startSec || 0,
                                    preset
                                  );
                                }}
                                className={`py-1 text-[11px] font-semibold rounded-md border cursor-pointer transition-colors ${
                                  selected
                                    ? 'bg-blue-600 border-blue-600 text-white'
                                    : isActive
                                      ? 'bg-white/10 border-white/15 text-slate-200 hover:bg-white/20'
                                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                {preset}s
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[11px] font-medium shrink-0 w-9 ${isActive ? 'text-slate-300' : 'text-slate-600'}`}>
                            Length
                          </span>
                          <input
                            type="number"
                            aria-label={`Custom duration in seconds for ${clip.title}`}
                            min={5}
                            max={120}
                            value={editingDurationValue}
                            onChange={(e) => setEditingDurationValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const parsedStart = parseTimecodeToSeconds(editingStartValue);
                                handleUpdateReelTiming(
                                  clip,
                                  parsedStart !== null ? parsedStart : clip.startSec || 0,
                                  Number(editingDurationValue) || clip.durationSec
                                );
                              } else if (e.key === 'Escape') {
                                setEditingDurationReelId(null);
                              }
                            }}
                            placeholder="5-120"
                            className={`flex-1 min-w-0 px-2 py-1 text-xs font-mono tabular-nums rounded-md border ${
                              isActive
                                ? 'bg-slate-800 border-white/20 text-white placeholder:text-slate-400'
                                : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const parsedStart = parseTimecodeToSeconds(editingStartValue);
                              handleUpdateReelTiming(
                                clip,
                                parsedStart !== null ? parsedStart : clip.startSec || 0,
                                Number(editingDurationValue) || clip.durationSec
                              );
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer shrink-0"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDurationReelId(null)}
                            className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer shrink-0 ${
                              isActive
                                ? 'text-slate-300 hover:bg-white/10'
                                : 'text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
                </>
              )}
            </div>
          </aside>

          {/* Center: Modern Screening Stage with Floating Quick Toolbar */}
          <div className="xl:col-span-4 flex flex-col items-center screening-stage rounded-2xl p-4 sm:p-5 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.55)] ring-1 ring-white/[0.06]">
            {/* Floating Compact Action Bar above Canvas */}
            <div className="w-full flex items-center justify-between gap-2 mb-4">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.08] border border-white/[0.1] backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => setStudioTool('edit')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                    studioTool === 'edit' ? 'bg-white text-slate-900' : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setStudioTool('resize')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                    studioTool === 'resize' ? 'bg-white text-slate-900' : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <Maximize2 className="w-3 h-3" />
                  Resize
                </button>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="font-mono tabular-nums text-slate-300 hidden sm:inline">
                  {customCssAspectRatio ? `${customWidth}×${customHeight}` : activeReel.captionStyle.aspectRatio || '9:16'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowSafeZones((s) => !s)}
                  className={`px-2 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                    showSafeZones
                      ? 'bg-blue-500/20 text-blue-300'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {showSafeZones ? 'Hide guides' : 'Guides'}
                </button>
              </div>
            </div>

            <ReelCanvasPreview
              reel={activeReel}
              showSafeZones={showSafeZones}
              variant="dark"
              onTimeUpdate={setCurrentPlaySec}
              externalSeekSec={seekSec}
              externalPlayToggleSeq={playToggleSeq}
              enableExport
              showCaptions={showActiveCaptions}
              onToggleCaptions={(next) => handleToggleReelCaptions(activeReel.id, next)}
              onReposition={(focalX, focalY) => handleStyleChange({ focalX, focalY })}
              onResize={(videoScale) => handleStyleChange({ videoScale })}
              ownerId={ownerId}
              onSaveVideo={onSaveVideo}
              onOpenSavedVideos={onOpenSavedVideos}
              onAttachSourceVideo={onAttachSourceVideo}
              onAttachVisualMedia={onAttachVisualMedia}
              onRemoveVisualMedia={onRemoveVisualMedia}
              sfxPrefs={activeSfxPrefs}
              mixerPrefs={activeMixerPrefs}
              musicPrefs={activeMusicPrefs}
              customMusicBlobs={customMusicBlobs}
              customSfxBlobs={customSfxBlobs}
              brollClips={activeBrollClips}
              timelineVideoClips={timelineSeq.videoClips}
              timelineAudioClips={timelineSeq.audioClips}
              mainReelOffsetSec={mainReelOffsetSec}
              showV1={showV1Track}
              showV2={showV2Track}
              showA1={showA1Track}
              canvasBackgroundColor={timelineSeq.backgroundColor}
              customCssAspectRatio={customCssAspectRatio}
              onPlayStateChange={setPreviewPlaying}
              onCaptionTransform={(patch) => handleStyleChange(patch)}
              onSelectActiveCaption={(idx) => setSelectedCaptionIdx(idx)}
            />

            <div className="w-full mt-3">
              <AudioMixerPanel
                mixerPrefs={activeMixerPrefs}
                theme="dark"
                compact
                onChange={(patch) => {
                  updateActiveMixerPrefs(patch);
                  if (typeof patch.sfxVolume === 'number') {
                    updateActiveSfxPrefs({ volume: patch.sfxVolume });
                  }
                }}
              />
            </div>

            {engagementInsights[activeReel.id] && (
              <div className="w-full mt-4 pt-3.5 border-t border-white/[0.08] text-xs text-slate-300 leading-relaxed">
                <span className="font-semibold text-amber-300">
                  {engagementInsights[activeReel.id].label || 'AI highlight'}
                </span>
                <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
                <span>{engagementInsights[activeReel.id].reason}</span>
              </div>
            )}

            {activeReel.status !== 'published' && (
              <div className="w-full mt-6 pt-4 border-t border-white/[0.09] flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400 truncate">
                  {saveMessage || 'Saved automatically'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void onSubmitForApproval(activeReel.id);
                    notify('Sent to approvals queue');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  {activeReel.status === 'pending_approval' ? 'In review' : 'Send for approval'}
                </button>
              </div>
            )}
          </div>

          {/* Right: 5-Tab Creator Controls */}
          <section className="xl:col-span-5 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex items-center gap-1 p-1.5 border-b border-slate-200/80 bg-slate-50/90 overflow-x-auto">
              {(
                [
                  { id: 'style', label: 'Style' },
                  { id: 'reframe', label: 'Reframe' },
                  { id: 'captions', label: 'Captions' },
                  { id: 'audio', label: 'Audio' },
                  { id: 'schedule', label: 'Publish' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightTab(tab.id)}
                  className={`flex-1 py-2 px-2.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    rightTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div
              style={
                rightPanelHeight === 'auto'
                  ? undefined
                  : { height: `${rightPanelHeight}px`, maxHeight: `${rightPanelHeight}px` }
              }
              className={`p-5 sm:p-6 space-y-6 ${rightPanelHeight === 'auto' ? '' : 'overflow-y-auto studio-scroll'}`}
            >
              <FeatureHelpBanner guideId={`tab_${rightTab}` as FeatureGuideId} compact />
              {/* TAB 1: Font, Size, Placement, Animation, Watermark */}
              {rightTab === 'style' && (
                <>
                  {/* Custom Brand Kits */}
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800">Brand kits</span>
                      <span className="text-[10px] text-slate-500">One-click style & outro</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {brandKits.map((kit) => (
                        <div
                          key={kit.id}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px]"
                        >
                          <button
                            type="button"
                            onClick={() => handleApplyBrandKit(kit)}
                            className="inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-blue-600 cursor-pointer"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-slate-200 shrink-0"
                              style={{ backgroundColor: kit.accentColor }}
                            />
                            {kit.name}
                          </button>
                          {!kit.id.startsWith('kit_editorial_clean') && !kit.id.startsWith('kit_creator_bold') && (
                            <button
                              type="button"
                              aria-label={`Delete ${kit.name}`}
                              onClick={() => setBrandKits(deleteBrandKit(kit.id))}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={kitNameDraft}
                        onChange={(e) => setKitNameDraft(e.target.value)}
                        placeholder="Kit name (e.g. Main Channel)"
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                      />
                      <input
                        type="text"
                        value={kitOutroDraft}
                        onChange={(e) => setKitOutroDraft(e.target.value)}
                        placeholder="Outro CTA text (optional)"
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!kitNameDraft.trim()}
                      onClick={handleSaveBrandKit}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      Save current style as kit
                    </button>
                  </div>

                  {/* Caption Animation Dropdown */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="caption-animation-select" className="text-xs font-semibold text-slate-800">
                        Caption animation
                      </label>
                      <span className="text-[11px] text-slate-500">
                        {CAPTION_ANIMATION_OPTIONS.length} styles
                      </span>
                    </div>
                    <select
                      id="caption-animation-select"
                      value={activeReel.captionStyle.animation || 'pop'}
                      onChange={(e) => handleStyleChange({ animation: e.target.value as CaptionAnimation })}
                      className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 cursor-pointer"
                    >
                      {CAPTION_ANIMATION_OPTIONS.map((anim) => (
                        <option key={anim.id} value={anim.id}>
                          {anim.label} — {anim.description}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      {CAPTION_ANIMATION_OPTIONS.find((a) => a.id === (activeReel.captionStyle.animation || 'pop'))?.description}
                    </p>
                  </div>

                  {/* Font Style Dropdown */}
                  <div className="pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="caption-font-select"
                        className="text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                      >
                        <Type className="w-3.5 h-3.5 text-slate-500" />
                        Font style
                      </label>
                      <span className="text-[11px] text-slate-500">
                        {CAPTION_FONT_OPTIONS.length} fonts
                      </span>
                    </div>
                    <select
                      id="caption-font-select"
                      value={activeReel.captionStyle.fontFamily}
                      onChange={(e) => handleStyleChange({ fontFamily: e.target.value })}
                      style={{ fontFamily: activeReel.captionStyle.fontFamily }}
                      className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 cursor-pointer"
                    >
                      {CAPTION_FONT_OPTIONS.map((font) => (
                        <option
                          key={font.label}
                          value={font.value}
                          style={{ fontFamily: font.value }}
                        >
                          {font.label}
                        </option>
                      ))}
                    </select>
                    <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                      <span
                        className="text-base leading-tight text-slate-900 truncate"
                        style={{ fontFamily: activeReel.captionStyle.fontFamily }}
                      >
                        {CAPTION_FONT_OPTIONS.find((f) => f.value === activeReel.captionStyle.fontFamily)?.sample || 'Ag'} · Caption preview
                      </span>
                      <span className="text-[10.5px] text-slate-400 shrink-0">
                        {CAPTION_FONT_OPTIONS.find((f) => f.value === activeReel.captionStyle.fontFamily)?.label}
                      </span>
                    </div>

                    {/* Caption Style Dropdown (moved directly below Font style) */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="caption-preset-select"
                          className="text-xs font-semibold text-slate-800"
                        >
                          Caption style
                        </label>
                        <span className="text-[11px] text-slate-500">
                          {PRESET_OPTIONS.length} styles
                        </span>
                      </div>
                      <select
                        id="caption-preset-select"
                        value={activeReel.captionStyle.preset}
                        onChange={(e) =>
                          handleStyleChange({ preset: e.target.value as CaptionPreset })
                        }
                        className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 cursor-pointer"
                      >
                        {PRESET_OPTIONS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {PRESET_OPTIONS.find((p) => p.id === activeReel.captionStyle.preset)?.description}
                      </p>
                    </div>
                  </div>

                  {/* Font Size & Placement */}
                  <div className="pt-4 border-t border-slate-100 space-y-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="caption-font-size" className="text-xs font-semibold text-slate-800">
                          Font size
                        </label>
                        <span className="text-xs font-mono tabular-nums text-slate-700">
                          {activeReel.captionStyle.fontSize}px
                        </span>
                      </div>
                      <input
                        id="caption-font-size"
                        type="range"
                        min={16}
                        max={46}
                        value={activeReel.captionStyle.fontSize}
                        onChange={(e) => handleStyleChange({ fontSize: Number(e.target.value) })}
                        className="w-full accent-blue-600"
                      />
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-slate-800 mb-2">Placement</span>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                        {(['top', 'center', 'bottom'] as CaptionPlacement[]).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => handleStyleChange({ placement: pos })}
                            className={`py-2 text-xs font-medium rounded-md capitalize cursor-pointer ${
                              activeReel.captionStyle.placement === pos
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {pos}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 items-center">
                      <div>
                        <div className="flex justify-between text-xs text-slate-600 mb-1">
                          <span>Vertical offset</span>
                          <span className="font-mono tabular-nums">{activeReel.captionStyle.verticalOffset}%</span>
                        </div>
                        <input
                          type="range"
                          min={12}
                          max={86}
                          value={activeReel.captionStyle.verticalOffset}
                          onChange={(e) => handleStyleChange({ verticalOffset: Number(e.target.value) })}
                          className="w-full accent-blue-600"
                        />
                      </div>
                      <div>
                        <span className="block text-xs text-slate-600 mb-1">Alignment</span>
                        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                          {(
                            [
                              { id: 'left', Icon: AlignLeft },
                              { id: 'center', Icon: AlignCenter },
                              { id: 'right', Icon: AlignRight },
                            ] as Array<{ id: CaptionAlignment; Icon: React.ComponentType<{ className?: string }> }>
                          ).map(({ id, Icon }) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleStyleChange({ alignment: id })}
                              aria-label={`Align ${id}`}
                              className={`p-1.5 rounded-md cursor-pointer ${
                                activeReel.captionStyle.alignment === id
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-500'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Colors & Watermark */}
                  <div className="pt-4 border-t border-slate-100 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <ColorPanel
                        label="Text color"
                        value={activeReel.captionStyle.textColor}
                        presets={TEXT_SWATCHES}
                        onChange={(hex) => handleStyleChange({ textColor: hex })}
                      />
                      <ColorPanel
                        label="Accent color"
                        value={activeReel.captionStyle.accentColor}
                        presets={ACCENT_SWATCHES}
                        onChange={(hex) => handleStyleChange({ accentColor: hex })}
                      />
                    </div>

                    <label className="block">
                      <span className="text-xs font-medium text-slate-600">Brand watermark handle</span>
                      <input
                        type="text"
                        value={activeReel.captionStyle.brandWatermark || ''}
                        onChange={(e) => handleStyleChange({ brandWatermark: e.target.value.slice(0, 60) })}
                        placeholder="e.g., @yourbrand"
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </label>
                  </div>

                  {/* Gradient Overlay */}
                  {(() => {
                    const gradCfg = extractGradientConfig(activeReel.captionStyle);
                    return (
                      <div className="pt-4 border-t border-slate-100 space-y-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold text-slate-800 block">
                              Gradient overlay
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Custom color fade across any edge of the frame
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={gradCfg.enabled}
                            onClick={() =>
                              handleStyleChange({
                                gradientEnabled: !gradCfg.enabled,
                                gradientColor: gradCfg.color,
                                gradientPosition: gradCfg.position,
                                gradientStyle: gradCfg.style,
                                gradientHeight: gradCfg.height,
                                gradientWidth: gradCfg.width,
                                gradientOpacity: gradCfg.opacity,
                              })
                            }
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
                              gradCfg.enabled ? 'bg-blue-600' : 'bg-slate-200'
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                                gradCfg.enabled ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        {gradCfg.enabled && (
                          <div className="space-y-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                            <ColorPanel
                              label="Gradient color"
                              value={gradCfg.color}
                              presets={GRADIENT_SWATCHES}
                              onChange={(hex) =>
                                handleStyleChange({ gradientEnabled: true, gradientColor: hex })
                              }
                            />

                            <div>
                              <span className="block text-[11px] font-medium text-slate-600 mb-1.5">
                                Position
                              </span>
                              <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-200/70">
                                {GRADIENT_POSITION_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      handleStyleChange({
                                        gradientEnabled: true,
                                        gradientPosition: opt.id,
                                      })
                                    }
                                    className={`py-1.5 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                                      gradCfg.position === opt.id
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <label className="block">
                              <span className="text-[11px] font-medium text-slate-600">
                                Gradient style
                              </span>
                              <select
                                value={gradCfg.style}
                                onChange={(e) =>
                                  handleStyleChange({
                                    gradientEnabled: true,
                                    gradientStyle: e.target.value as typeof gradCfg.style,
                                  })
                                }
                                className="mt-1 w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-900 cursor-pointer"
                              >
                                {GRADIENT_STYLE_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <div className="space-y-2.5 pt-1">
                              <label className="block">
                                <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                                  <span>Height</span>
                                  <span className="font-mono tabular-nums">{Math.round(gradCfg.height)}%</span>
                                </div>
                                <input
                                  type="range"
                                  min={10}
                                  max={100}
                                  value={gradCfg.height}
                                  onChange={(e) =>
                                    handleStyleChange({
                                      gradientEnabled: true,
                                      gradientHeight: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-600"
                                />
                              </label>
                              <label className="block">
                                <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                                  <span>Width</span>
                                  <span className="font-mono tabular-nums">{Math.round(gradCfg.width)}%</span>
                                </div>
                                <input
                                  type="range"
                                  min={10}
                                  max={100}
                                  value={gradCfg.width}
                                  onChange={(e) =>
                                    handleStyleChange({
                                      gradientEnabled: true,
                                      gradientWidth: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-600"
                                />
                              </label>
                              <label className="block">
                                <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                                  <span>Opacity</span>
                                  <span className="font-mono tabular-nums">{Math.round(gradCfg.opacity)}%</span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={gradCfg.opacity}
                                  onChange={(e) =>
                                    handleStyleChange({
                                      gradientEnabled: true,
                                      gradientOpacity: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-600"
                                />
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}

              {/* TAB 2: Timing, Framing & One-Click Brand Templates */}
              {rightTab === 'reframe' && (
                <div className="space-y-6">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        Start time & duration
                      </span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-blue-600">
                        {formatTimecode(activeReel.startSec || 0)} – {formatTimecode((activeReel.startSec || 0) + activeReel.durationSec)} ({Math.round(activeReel.durationSec)}s)
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-slate-600">
                        Starting time (mm:ss or seconds)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          aria-label="Active reel start time"
                          value={activeStartDraft}
                          onChange={(e) => setActiveStartDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const parsedStart = parseTimecodeToSeconds(activeStartDraft);
                              handleUpdateActiveReelTiming(
                                parsedStart !== null ? parsedStart : activeReel.startSec || 0,
                                Number(activeDurationDraft) || activeReel.durationSec
                              );
                            }
                          }}
                          placeholder="00:00 or 45"
                          className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateActiveReelTiming(
                              Math.max(0, (activeReel.startSec || 0) - 5),
                              activeReel.durationSec
                            )
                          }
                          className="px-2 py-1.5 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer shrink-0"
                        >
                          -5s
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateActiveReelTiming(
                              (activeReel.startSec || 0) + 5,
                              activeReel.durationSec
                            )
                          }
                          className="px-2 py-1.5 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer shrink-0"
                        >
                          +5s
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateActiveReelTiming(0, activeReel.durationSec)}
                          className="px-2 py-1.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer shrink-0"
                        >
                          00:00
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {REEL_DURATION_PRESETS.map((preset) => {
                        const active = Math.round(activeReel.durationSec) === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              const parsedStart = parseTimecodeToSeconds(activeStartDraft);
                              handleUpdateActiveReelTiming(
                                parsedStart !== null ? parsedStart : activeReel.startSec || 0,
                                preset
                              );
                            }}
                            className={`py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'border-blue-600 bg-blue-50 text-blue-700'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            {preset}s
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        aria-label="Custom active reel duration in seconds"
                        min={5}
                        max={120}
                        value={activeDurationDraft}
                        onChange={(e) => setActiveDurationDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const parsedStart = parseTimecodeToSeconds(activeStartDraft);
                            handleUpdateActiveReelTiming(
                              parsedStart !== null ? parsedStart : activeReel.startSec || 0,
                              Number(activeDurationDraft) || activeReel.durationSec
                            );
                          }
                        }}
                        placeholder="e.g. 25"
                        className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
                      />
                      <span className="text-xs text-slate-500 shrink-0">sec</span>
                      <button
                        type="button"
                        onClick={() => {
                          const parsedStart = parseTimecodeToSeconds(activeStartDraft);
                          handleUpdateActiveReelTiming(
                            parsedStart !== null ? parsedStart : activeReel.startSec || 0,
                            Number(activeDurationDraft) || activeReel.durationSec
                          );
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors shrink-0"
                      >
                        Apply
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      {(() => {
                        const srcDur = getSourceDurationForReel(activeReel);
                        return srcDur > 0
                          ? `Source length: ${formatTimecode(srcDur)}. Enter start as mm:ss or seconds, and duration from 5 to 120s.`
                          : 'Enter start time as mm:ss or seconds, and duration from 5 to 120s. Captions rescale automatically when duration changes.';
                      })()}
                    </p>
                  </div>

                  {(activeReel.sourceIsAudio || activeReel.visualMediaUrl) && onAttachVisualMedia && (
                    <div className="space-y-2.5 pt-4 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <ImagePlus className="w-3.5 h-3.5 text-slate-500" />
                          Audio reel image or video
                        </span>
                        {activeReel.visualMediaUrl && onRemoveVisualMedia && (
                          <button
                            type="button"
                            onClick={() => void Promise.resolve(onRemoveVisualMedia(activeReel.id))}
                            className="text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <input
                        ref={reframeVisualInputRef}
                        type="file"
                        accept="image/*,video/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setIsAttachingReframeVisual(true);
                          setStudioError('');
                          void Promise.resolve(onAttachVisualMedia(activeReel.id, file))
                            .then(() => notify('Background media updated'))
                            .catch((err) => {
                              setStudioError(
                                err instanceof Error ? err.message : 'Could not attach image or video.'
                              );
                            })
                            .finally(() => setIsAttachingReframeVisual(false));
                        }}
                      />
                      {activeReel.visualMediaUrl && activeReel.visualMediaType ? (
                        <div className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 bg-slate-50">
                          <div className="w-12 h-12 rounded-md overflow-hidden bg-slate-900 shrink-0">
                            {activeReel.visualMediaType === 'image' ? (
                              <img
                                src={activeReel.visualMediaUrl}
                                alt={activeReel.visualMediaName || activeReel.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <video
                                src={activeReel.visualMediaUrl}
                                muted
                                playsInline
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-slate-900 truncate">
                              {activeReel.visualMediaName || 'Custom backdrop'}
                            </p>
                            <p className="text-[11px] text-slate-500 capitalize">
                              {activeReel.visualMediaType} paired with your MP3/audio
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={isAttachingReframeVisual}
                            onClick={() => reframeVisualInputRef.current?.click()}
                            className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            {isAttachingReframeVisual ? 'Saving...' : 'Replace'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isAttachingReframeVisual}
                          onClick={() => reframeVisualInputRef.current?.click()}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer transition-colors disabled:opacity-50"
                        >
                          {isAttachingReframeVisual ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ImagePlus className="w-3.5 h-3.5" />
                          )}
                          {isAttachingReframeVisual ? 'Uploading...' : 'Upload image or video'}
                        </button>
                      )}
                      <p className="text-[11px] text-slate-500 leading-snug">
                        This image or looping muted video plays behind your MP3/audio file in both preview and exported reels.
                      </p>
                    </div>
                  )}

                  <div className="space-y-3 pt-4 border-t border-slate-100">
                    <span className="block text-xs font-semibold text-slate-800">Framing mode</span>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      {(
                        [
                          { id: 'cover', label: 'Smart crop' },
                          { id: 'contain_blur', label: 'Fit + blur backdrop' },
                        ] as Array<{ id: VideoFitMode; label: string }>
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleStyleChange({ fitMode: m.id })}
                          className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                            (activeReel.captionStyle.fitMode || 'contain_blur') === m.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <label className="block">
                        <div className="flex justify-between text-xs text-slate-600 mb-1">
                          <span>Horizontal focus</span>
                          <span className="font-mono tabular-nums">{activeReel.captionStyle.focalX ?? 50}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={activeReel.captionStyle.focalX ?? 50}
                          onChange={(e) => handleStyleChange({ focalX: Number(e.target.value) })}
                          className="w-full accent-blue-600"
                        />
                      </label>
                      <label className="block">
                        <div className="flex justify-between text-xs text-slate-600 mb-1">
                          <span>Vertical focus</span>
                          <span className="font-mono tabular-nums">{activeReel.captionStyle.focalY ?? 45}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={activeReel.captionStyle.focalY ?? 45}
                          onChange={(e) => handleStyleChange({ focalY: Number(e.target.value) })}
                          className="w-full accent-blue-600"
                        />
                      </label>
                    </div>

                    <div className="space-y-3">
                      <label className="block">
                        <div className="flex justify-between text-xs text-slate-600 mb-1">
                          <span>Video scale (zoom)</span>
                          <span className="font-mono tabular-nums">{activeReel.captionStyle.videoScale ?? 100}%</span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={300}
                          step={1}
                          value={activeReel.captionStyle.videoScale ?? 100}
                          onChange={(e) => handleStyleChange({ videoScale: Number(e.target.value) })}
                          className="w-full accent-blue-600"
                        />
                        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-0.5 font-mono">
                          <span>50%</span>
                          <span>100%</span>
                          <span>200%</span>
                          <span>300%</span>
                        </div>
                      </label>

                      <div className="flex items-center gap-1.5">
                        {[75, 100, 125, 150, 200].map((presetScale) => {
                          const currentScale = activeReel.captionStyle.videoScale ?? 100;
                          const isActive = Math.round(currentScale) === presetScale;
                          return (
                            <button
                              key={presetScale}
                              type="button"
                              onClick={() => handleStyleChange({ videoScale: presetScale })}
                              className={`flex-1 py-1 text-[11px] font-mono rounded-md border transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-blue-50 border-blue-200 text-blue-700 font-semibold'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {presetScale}%
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500">
                        Drag preview to move · Drag corners to resize.
                      </span>
                      {((activeReel.captionStyle.focalX ?? 50) !== 50 ||
                        (activeReel.captionStyle.focalY ?? 45) !== 45 ||
                        (activeReel.captionStyle.videoScale ?? 100) !== 100) && (
                        <button
                          type="button"
                          onClick={() => handleStyleChange({ focalX: 50, focalY: 45, videoScale: 100 })}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reset framing
                        </button>
                      )}
                    </div>
                  </div>

                  {/* One-Click Brand Templates */}
                  <div className="space-y-3 pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <BookmarkPlus className="w-3.5 h-3.5 text-slate-500" />
                        One-click brand templates
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newTemplateName}
                        onChange={(e) => setNewTemplateName(e.target.value.slice(0, 80))}
                        placeholder="Template name"
                        className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newTemplateHandle}
                          onChange={(e) => setNewTemplateHandle(e.target.value.slice(0, 60))}
                          placeholder="@handle"
                          className="min-w-0 flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveTemplate()}
                          className="px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {allBrandTemplates.map((tpl) => (
                        <div
                          key={tpl.id}
                          className="p-3 rounded-xl border border-slate-200/90 hover:border-slate-300 transition-colors flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-9 h-9 rounded-lg flex items-center justify-center text-sm font-bold shrink-0 ring-1 ring-black/10"
                              style={{
                                backgroundColor: tpl.captionStyle.accentColor || '#2563EB',
                                color: tpl.captionStyle.textColor || '#FFFFFF',
                                fontFamily: tpl.captionStyle.fontFamily,
                              }}
                            >
                              Aa
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">{tpl.name}</p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {tpl.captionStyle.aspectRatio || '9:16'} · {tpl.captionStyle.animation || 'pop'} · {tpl.handle || 'No handle'}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                handleStyleChange({ ...tpl.captionStyle, brandWatermark: tpl.handle || tpl.captionStyle.brandWatermark });
                                notify(`Applied ${tpl.name}`);
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 cursor-pointer"
                            >
                              Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void onApplyTemplateToAll(tpl);
                                notify(`Applied ${tpl.name} to all reels`);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 cursor-pointer"
                            >
                              All
                            </button>
                            {!tpl.isStarter && (
                              <button
                                type="button"
                                aria-label="Delete template"
                                onClick={() => void onDeleteBrandTemplate(tpl.id)}
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: Transcript / Caption Lines */}
              {rightTab === 'captions' && (
                <div className="space-y-4">
                  {/* AI High-Retention Hook Generator */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-xs font-semibold text-slate-900">
                          Opening hook ideas
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          Stop-scroll lines for the first 3 seconds
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isGeneratingHooks}
                        onClick={() => void handleGenerateHooks()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        {isGeneratingHooks ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {isGeneratingHooks ? 'Generating...' : hookOptions.length > 0 ? 'Regenerate' : 'Generate hooks'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'mix', label: 'Mix' },
                          { id: 'curiosity', label: 'Curiosity' },
                          { id: 'contrarian', label: 'Contrarian' },
                          { id: 'story', label: 'Story' },
                          { id: 'value', label: 'Direct value' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setHookStyle(opt.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            hookStyle === opt.id
                              ? 'bg-slate-900 text-white'
                              : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-600">Active opening hook</span>
                      <input
                        type="text"
                        value={activeReel.hook}
                        onChange={(e) =>
                          void onUpdateReel({ ...activeReel, hook: e.target.value.slice(0, 240) })
                        }
                        placeholder="First line viewers read or hear..."
                        className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </label>

                    {hookError && (
                      <p className="text-xs font-medium text-red-600">{hookError}</p>
                    )}

                    {hookOptions.length > 0 && (
                      <div className="space-y-2 pt-1">
                        {hookOptions.map((opt, idx) => {
                          const isCurrent =
                            activeReel.hook.trim().toLowerCase() === opt.text.trim().toLowerCase();
                          return (
                            <div
                              key={`${opt.angle}-${idx}`}
                              className={`rounded-lg border p-2.5 space-y-1.5 transition-colors ${
                                isCurrent
                                  ? 'border-blue-400 bg-blue-50/40'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <p className="text-xs font-semibold text-slate-900 leading-snug">
                                {opt.text}
                              </p>
                              <p className="text-[11px] text-slate-500 leading-snug">
                                <span className="font-semibold text-slate-700">{opt.angle}</span>
                                {opt.reason ? ` · ${opt.reason}` : ''}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleApplyHook(opt, false)}
                                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
                                >
                                  {isCurrent ? 'Selected hook' : 'Use hook'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleApplyHook(opt, true)}
                                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer transition-colors"
                                >
                                  Apply to 1st caption
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* AI Retention Review Scorecard */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                          AI retention review
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Score hook strength, pacing, clarity, and CTA with one-click fixes.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isReviewingReel}
                        onClick={() => void handleReviewReel()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 shrink-0"
                      >
                        {isReviewingReel ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        {isReviewingReel ? 'Scoring...' : reelReview ? 'Re-score' : 'Score reel'}
                      </button>
                    </div>

                    {reviewError && (
                      <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                        {reviewError}
                      </p>
                    )}

                    {reelReview && (
                      <div className="space-y-3 pt-2 border-t border-slate-200/80">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex flex-col items-center justify-center shrink-0">
                            <span
                              className={`text-base font-bold font-mono tabular-nums leading-none ${
                                reelReview.overallScore >= 80
                                  ? 'text-emerald-600'
                                  : reelReview.overallScore >= 60
                                    ? 'text-blue-600'
                                    : 'text-amber-600'
                              }`}
                            >
                              {reelReview.overallScore}
                            </span>
                            <span className="text-[9px] font-semibold text-slate-400 uppercase mt-0.5">
                              Score
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-700 leading-snug">{reelReview.summary}</p>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              ['Hook', reelReview.hookScore],
                              ['Pacing', reelReview.pacingScore],
                              ['Clarity', reelReview.clarityScore],
                              ['CTA', reelReview.ctaScore],
                            ] as const
                          ).map(([label, val]) => (
                            <div key={label} className="bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-slate-500 font-medium">{label}</span>
                                <span className="font-mono tabular-nums font-semibold text-slate-800">{val}</span>
                              </div>
                              <div className="h-1 bg-slate-100 rounded-full mt-1 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    val >= 80 ? 'bg-emerald-500' : val >= 60 ? 'bg-blue-500' : 'bg-amber-500'
                                  }`}
                                  style={{ width: `${val}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {reelReview.strengths.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                              Strengths
                            </span>
                            {reelReview.strengths.map((s, idx) => (
                              <p key={idx} className="text-[11px] text-slate-600 leading-snug">
                                • {s}
                              </p>
                            ))}
                          </div>
                        )}

                        {reelReview.improvements.length > 0 && (
                          <div className="space-y-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Suggested fixes
                            </span>
                            {reelReview.improvements.map((imp, idx) => (
                              <div
                                key={idx}
                                className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-1.5"
                              >
                                <p className="text-[11px] font-semibold text-slate-900">{imp.issue}</p>
                                <p className="text-[11px] text-slate-600 leading-snug">{imp.fix}</p>
                                {imp.applyField && imp.suggestedText && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!activeReel) return;
                                      if (imp.applyField === 'hook') {
                                        void onUpdateReel({ ...activeReel, hook: imp.suggestedText.slice(0, 240) });
                                        notify('Applied AI hook fix');
                                      } else if (imp.applyField === 'title') {
                                        void onUpdateReel({ ...activeReel, title: imp.suggestedText.slice(0, 140) });
                                        notify('Applied AI title fix');
                                      } else if (imp.applyField === 'description') {
                                        void onUpdateReel({ ...activeReel, description: imp.suggestedText.slice(0, 1200) });
                                        notify('Applied AI caption fix');
                                      }
                                    }}
                                    className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer transition-colors"
                                  >
                                    Apply to {imp.applyField}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Timed captions ({activeReel.captions.length})
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleToggleReelCaptions(activeReel.id, !showActiveCaptions)}
                        aria-pressed={showActiveCaptions}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          showActiveCaptions
                            ? 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                            : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {showActiveCaptions ? (
                          <Captions className="w-3.5 h-3.5" />
                        ) : (
                          <CaptionsOff className="w-3.5 h-3.5" />
                        )}
                        {showActiveCaptions ? 'Captions: On' : 'Captions: Off'}
                      </button>
                      <button
                        type="button"
                        onClick={handleAddCaptionLine}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add line
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {activeReel.captions.map((seg, idx) => {
                      const isActive =
                        currentPlaySec >= seg.startSec && currentPlaySec <= seg.endSec;
                      return (
                        <div
                          key={idx}
                          className={`p-3 rounded-lg border transition-colors ${
                            isActive ? 'border-blue-500 bg-blue-50/30' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <button
                              type="button"
                              onClick={() => setSeekSec(seg.startSec + 0.05)}
                              className="text-xs font-mono tabular-nums text-blue-600 hover:underline cursor-pointer"
                            >
                              {formatTimecode(seg.startSec)} – {formatTimecode(seg.endSec)}
                            </button>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={seg.emphasisWord}
                                onChange={(e) => handleCaptionEdit(idx, { emphasisWord: e.target.value })}
                                placeholder="Highlight word"
                                className="w-28 px-2 py-1 text-xs border border-slate-200 rounded bg-white text-slate-700"
                              />
                              <button
                                type="button"
                                aria-label="Remove caption line"
                                onClick={() => handleRemoveCaptionLine(idx)}
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <textarea
                            rows={2}
                            value={seg.text}
                            placeholder="Type caption (Enter for new line)..."
                            onChange={(e) => handleCaptionEdit(idx, { text: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md bg-white text-slate-900 resize-y leading-snug"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 4: Pro Audio Enhancement + SFX Library + Voice Dubbing */}
              {rightTab === 'audio' && (
                <div className="space-y-6">
                  {/* Royalty-Free Background Audio Track Library & Custom Upload */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <Music2 className="w-3.5 h-3.5 text-blue-600" />
                        Background music library
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 truncate max-w-[140px]">
                        {activeCustomMusicRecord
                          ? activeCustomMusicRecord.name
                          : activeMusicMeta
                            ? `${activeMusicMeta.title} · ${activeMusicMeta.bpm}`
                            : 'Off'}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 leading-snug">
                      Pick a royalty-free beat or upload your own audio track to loop behind the reel.
                    </p>

                    {/* Dropdown selector + live preview button */}
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Background music track"
                        value={activeMusicPrefs.trackId}
                        onChange={(e) => {
                          const nextId = e.target.value as MusicTrackId;
                          stopMusicAudition();
                          setCustomMusicError('');
                          updateActiveMusicPrefs({ trackId: nextId });
                          if (nextId !== 'none' && activeMixerPrefs.musicVolume <= 0.01) {
                            updateActiveMixerPrefs({ musicVolume: 0.45 });
                          }
                          if (nextId === 'none') {
                            notify('Background music turned off');
                          } else if (isCustomMusicId(nextId)) {
                            const raw = stripCustomMusicPrefix(nextId);
                            const rec = customMusicList.find((r) => r.id === raw);
                            notify(`Selected: ${rec?.name || 'Uploaded track'}`);
                          } else {
                            const meta = getMusicTrackMeta(nextId);
                            if (meta) notify(`Beat selected: ${meta.title}`);
                          }
                        }}
                        className="flex-1 min-w-0 h-9 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 cursor-pointer"
                      >
                        <option value="none">None — Original audio only</option>
                        <optgroup label="Royalty-free beats">
                          {MUSIC_LIBRARY.map((track) => (
                            <option key={track.id} value={track.id}>
                              {track.title} ({track.genre} · {track.bpm} BPM)
                            </option>
                          ))}
                        </optgroup>
                        {customMusicList.length > 0 && (
                          <optgroup label="Your uploaded music">
                            {customMusicList.map((rec) => (
                              <option key={rec.id} value={`custom:${rec.id}`}>
                                {rec.name}
                                {rec.durationSec > 0 ? ` (${formatTimecode(rec.durationSec)})` : ''}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>

                      <button
                        type="button"
                        disabled={activeMusicPrefs.trackId === 'none'}
                        aria-label={
                          auditionTrackId === activeMusicPrefs.trackId
                            ? 'Stop music preview'
                            : 'Preview selected music'
                        }
                        title={
                          activeMusicPrefs.trackId === 'none'
                            ? 'Select a track to preview'
                            : auditionTrackId === activeMusicPrefs.trackId
                              ? 'Stop preview'
                              : 'Preview track'
                        }
                        onClick={() => void handleToggleMusicAudition(activeMusicPrefs.trackId)}
                        className={`h-9 w-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                          activeMusicPrefs.trackId === 'none'
                            ? 'bg-slate-50 border-slate-200 text-slate-300 cursor-not-allowed'
                            : auditionTrackId === activeMusicPrefs.trackId
                              ? 'bg-blue-600 border-blue-600 text-white cursor-pointer'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 cursor-pointer'
                        }`}
                      >
                        {auditionTrackId === activeMusicPrefs.trackId ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4 translate-x-[0.5px]" />
                        )}
                      </button>
                    </div>

                    {/* Active track detail strip (mood for built-in, file info & remove for custom upload) */}
                    {activeMusicMeta && (
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: activeMusicMeta.accentColor }}
                        />
                        <span className="truncate">
                          {activeMusicMeta.genre} · {activeMusicMeta.bpm} BPM · {activeMusicMeta.mood}
                        </span>
                      </div>
                    )}

                    {activeCustomMusicRecord && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-blue-50/60 border border-blue-200 text-[11px] text-slate-700">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">
                            {activeCustomMusicRecord.name}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Uploaded
                            {activeCustomMusicRecord.durationSec > 0
                              ? ` · ${formatTimecode(activeCustomMusicRecord.durationSec)}`
                              : ''}
                            {` · ${(activeCustomMusicRecord.sizeBytes / (1024 * 1024)).toFixed(1)} MB`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCustomMusic(activeCustomMusicRecord)}
                          title="Remove uploaded music"
                          aria-label={`Remove ${activeCustomMusicRecord.name}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Upload own music file */}
                    <div>
                      <input
                        ref={customMusicInputRef}
                        type="file"
                        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.webm"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            void handleUploadCustomMusic(file);
                          }
                        }}
                      />
                      <button
                        type="button"
                        disabled={isUploadingCustomMusic}
                        onClick={() => {
                          setCustomMusicError('');
                          customMusicInputRef.current?.click();
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-dashed border-slate-300 rounded-lg hover:bg-slate-50 hover:border-blue-400 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                      >
                        {isUploadingCustomMusic ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 text-blue-600" />
                        )}
                        <span>
                          {isUploadingCustomMusic
                            ? 'Adding music file...'
                            : 'Upload your own music'}
                        </span>
                      </button>
                      <p className="mt-1 text-[10px] text-slate-400">
                        MP3, WAV, M4A, AAC, OGG, FLAC or WebM · up to{' '}
                        {Math.round(MAX_CUSTOM_MUSIC_BYTES / (1024 * 1024))} MB
                      </p>
                      {customMusicError && (
                        <p className="mt-1.5 text-[11px] font-medium text-red-600">
                          {customMusicError}
                        </p>
                      )}
                    </div>

                    {/* Volume & Ducking controls */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-700">Music volume</span>
                          <span className="font-mono text-slate-600">
                            {Math.round(activeMixerPrefs.musicVolume * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={150}
                          step={5}
                          value={Math.round(activeMixerPrefs.musicVolume * 100)}
                          onChange={(e) =>
                            updateActiveMixerPrefs({
                              musicVolume: Number(e.target.value) / 100,
                            })
                          }
                          aria-label="Music volume"
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                      </div>

                      <div className="pt-2 border-t border-slate-200/80 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-semibold text-slate-700">
                              Auto-ducking
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Lower music while voiceover plays
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={activeMusicPrefs.duckingEnabled}
                            onClick={() =>
                              updateActiveMusicPrefs({
                                duckingEnabled: !activeMusicPrefs.duckingEnabled,
                              })
                            }
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                              activeMusicPrefs.duckingEnabled
                                ? 'bg-blue-600 border-blue-600'
                                : 'bg-slate-200 border-slate-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                activeMusicPrefs.duckingEnabled ? 'translate-x-4' : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                        </div>

                        {activeMusicPrefs.duckingEnabled && (
                          <>
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium text-slate-600">Duck level</span>
                                <span className="font-mono text-slate-600">
                                  {Math.round(activeMusicPrefs.duckLevel * 100)}% (
                                  {(20 * Math.log10(Math.max(0.01, activeMusicPrefs.duckLevel))).toFixed(1)}{' '}
                                  dB)
                                </span>
                              </div>
                              <input
                                type="range"
                                min={5}
                                max={90}
                                step={1}
                                value={Math.round(activeMusicPrefs.duckLevel * 100)}
                                onChange={(e) =>
                                  updateActiveMusicPrefs({
                                    duckLevel: Number(e.target.value) / 100,
                                  })
                                }
                                aria-label="Duck level"
                                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium text-slate-600">Duck smoothness</span>
                                <span className="font-mono text-[10px] text-slate-500">
                                  {getDuckAttackMs(activeMusicPrefs.duckSmoothness)} ms
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                {(['fast', 'balanced', 'smooth'] as DuckSmoothness[]).map((mode) => (
                                  <button
                                    key={mode}
                                    type="button"
                                    onClick={() => updateActiveMusicPrefs({ duckSmoothness: mode })}
                                    className={`py-1 rounded-md text-[10.5px] font-semibold capitalize border transition-colors cursor-pointer ${
                                      activeMusicPrefs.duckSmoothness === mode
                                        ? 'bg-slate-900 border-slate-900 text-white'
                                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {mode}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Compact visual comparison: full vs ducked level */}
                            <div className="pt-1 space-y-1">
                              <div className="flex items-center gap-2 text-[10px] text-slate-500">
                                <span className="w-11 shrink-0">Full</span>
                                <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                  <div
                                    className="h-full bg-slate-500 rounded-full transition-all"
                                    style={{
                                      width: `${Math.min(100, (activeMixerPrefs.musicVolume / 1.5) * 100)}%`,
                                    }}
                                  />
                                </div>
                                <span className="w-8 text-right font-mono shrink-0">
                                  {Math.round(activeMixerPrefs.musicVolume * 100)}%
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[10px] text-slate-500">
                                <span className="w-11 shrink-0">Ducked</span>
                                <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                  <div
                                    className="h-full bg-blue-600 rounded-full transition-all"
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        ((activeMixerPrefs.musicVolume * activeMusicPrefs.duckLevel) / 1.5) * 100
                                      )}%`,
                                    }}
                                  />
                                </div>
                                <span className="w-8 text-right font-mono shrink-0">
                                  {Math.round(activeMixerPrefs.musicVolume * activeMusicPrefs.duckLevel * 100)}%
                                </span>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-slate-200" />

                  {/* Royalty-Free Sound Effects Library synced to caption highlights */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-slate-500" />
                        Sound effects library
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activeSfxPrefs.enabled}
                        onClick={() => {
                          const nextEnabled = !activeSfxPrefs.enabled;
                          updateActiveSfxPrefs({ enabled: nextEnabled });
                          notify(
                            nextEnabled
                              ? 'SFX auto-synced to caption highlights'
                              : 'Sound effects turned off'
                          );
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
                          activeSfxPrefs.enabled
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {activeSfxPrefs.enabled ? 'Auto-sync: On' : 'Auto-sync: Off'}
                      </button>
                    </div>

                    <p className="text-[11px] text-slate-500 leading-snug">
                      Royalty-free risers, whooshes, and pops that play live in preview and mix cleanly into exported reels.
                    </p>

                    <button
                      type="button"
                      onClick={() => {
                        setSfxModalInitialId(activeSfxPrefs.riserId);
                        setSfxModalOpen(true);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-blue-400 transition-colors cursor-pointer"
                    >
                      <Waves className="w-3.5 h-3.5 text-blue-600" />
                      Open waveform preview player
                    </button>

                    {/* Upload Your Own Custom SFX File */}
                    <div className="p-3 rounded-xl border border-fuchsia-200 bg-fuchsia-50/50 space-y-2">
                      <input
                        ref={customSfxInputRef}
                        type="file"
                        accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) void handleUploadCustomSfx(file, customSfxTargetCat);
                        }}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-fuchsia-900">
                          Upload your own sound effect
                        </span>
                        <select
                          aria-label="Category for uploaded sound effect"
                          value={customSfxTargetCat}
                          onChange={(e) => setCustomSfxTargetCat(e.target.value as SfxCategory)}
                          className="text-[11px] px-1.5 py-0.5 border border-fuchsia-200 rounded bg-white text-slate-700"
                        >
                          <option value="riser">Riser slot</option>
                          <option value="whoosh">Whoosh slot</option>
                          <option value="pop">Pop slot</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={isUploadingCustomSfx}
                        onClick={() => customSfxInputRef.current?.click()}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-fuchsia-600 hover:bg-fuchsia-700 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {isUploadingCustomSfx ? 'Saving sound...' : 'Upload MP3 / WAV / M4A'}
                      </button>
                      {customSfxList.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {customSfxList.map((rec) => {
                            const fullId = `custom:${rec.id}`;
                            const active =
                              activeSfxPrefs.riserId === fullId ||
                              activeSfxPrefs.whooshId === fullId ||
                              activeSfxPrefs.popId === fullId;
                            return (
                              <div
                                key={rec.id}
                                className={`flex items-center gap-2 p-1.5 rounded-lg border text-[11px] ${
                                  active ? 'border-fuchsia-500 bg-white' : 'border-fuchsia-100 bg-white/80'
                                }`}
                              >
                                <button
                                  type="button"
                                  aria-label={`Play ${rec.name}`}
                                  onClick={() => {
                                    const blob = customSfxBlobs[rec.id];
                                    if (blob) void playCustomSfxBlob(rec.id, blob, { volume: activeMixerPrefs.sfxVolume });
                                  }}
                                  className="w-6 h-6 rounded bg-fuchsia-600 text-white flex items-center justify-center shrink-0 cursor-pointer"
                                >
                                  <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const slot = rec.category === 'custom' ? customSfxTargetCat : rec.category;
                                    if (slot === 'riser') updateActiveSfxPrefs({ enabled: true, riserEnabled: true, riserId: fullId });
                                    else if (slot === 'whoosh') updateActiveSfxPrefs({ enabled: true, whooshEnabled: true, whooshId: fullId });
                                    else updateActiveSfxPrefs({ enabled: true, popEnabled: true, popId: fullId });
                                    notify(`"${rec.name}" synced to ${slot}s`);
                                  }}
                                  className="min-w-0 flex-1 text-left truncate font-medium text-slate-800 cursor-pointer"
                                >
                                  {rec.name}
                                </button>
                                <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                  {rec.durationSec.toFixed(1)}s
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Inspect ${rec.name} waveform`}
                                  onClick={() => {
                                    setSfxModalInitialId(fullId);
                                    setSfxModalOpen(true);
                                  }}
                                  className="p-1 text-slate-400 hover:text-fuchsia-700 cursor-pointer"
                                >
                                  <Waves className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${rec.name}`}
                                  onClick={() => void handleDeleteCustomSfx(rec.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Dedicated Custom Audio Mixer Sliders */}
                    <AudioMixerPanel
                      mixerPrefs={activeMixerPrefs}
                      theme="light"
                      onChange={(patch) => {
                        updateActiveMixerPrefs(patch);
                        if (typeof patch.sfxVolume === 'number') {
                          updateActiveSfxPrefs({ volume: patch.sfxVolume });
                        }
                      }}
                    />

                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-medium text-slate-600">
                          Auto-sync pattern
                        </span>
                        <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-200/70 rounded-lg">
                          {(
                            [
                              { id: 'highlights', label: 'Highlights' },
                              { id: 'every_caption', label: 'Every line' },
                              { id: 'hook_only', label: 'Hook only' },
                            ] as Array<{ id: SfxAutoSyncMode; label: string }>
                          ).map((mode) => (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() =>
                                updateActiveSfxPrefs({
                                  enabled: true,
                                  autoSyncMode: mode.id,
                                })
                              }
                              className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                                activeSfxPrefs.autoSyncMode === mode.id
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {mode.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-slate-600">SFX volume</span>
                          <span className="font-mono tabular-nums text-slate-700 font-semibold">
                            {Math.round(activeSfxPrefs.volume * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Sound effects volume"
                          min={10}
                          max={100}
                          step={5}
                          value={Math.round(activeSfxPrefs.volume * 100)}
                          onChange={(e) =>
                            updateActiveSfxPrefs({
                              volume: Math.max(0.1, Math.min(1, Number(e.target.value) / 100)),
                            })
                          }
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>
                    </div>

                    {(['riser', 'whoosh', 'pop'] as SfxCategory[]).map((category) => {
                      const catMeta = SFX_CATEGORY_META[category];
                      const items = SFX_LIBRARY.filter((item) => item.category === category);
                      const isCatEnabled =
                        category === 'riser'
                          ? activeSfxPrefs.riserEnabled
                          : category === 'whoosh'
                            ? activeSfxPrefs.whooshEnabled
                            : activeSfxPrefs.popEnabled;
                      const selectedId =
                        category === 'riser'
                          ? activeSfxPrefs.riserId
                          : category === 'whoosh'
                            ? activeSfxPrefs.whooshId
                            : activeSfxPrefs.popId;

                      return (
                        <div key={category} className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className={`text-[11px] font-semibold uppercase tracking-wide ${catMeta.accentClass}`}>
                              {catMeta.label} · Royalty-free
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (category === 'riser') {
                                  updateActiveSfxPrefs({ riserEnabled: !isCatEnabled });
                                } else if (category === 'whoosh') {
                                  updateActiveSfxPrefs({ whooshEnabled: !isCatEnabled });
                                } else {
                                  updateActiveSfxPrefs({ popEnabled: !isCatEnabled });
                                }
                              }}
                              className={`text-[11px] font-medium cursor-pointer ${
                                isCatEnabled
                                  ? 'text-blue-600 hover:text-blue-700'
                                  : 'text-slate-400 hover:text-slate-600'
                              }`}
                            >
                              {isCatEnabled ? 'Active' : 'Muted'}
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            {items.map((sfx) => {
                              const isSelected = selectedId === sfx.id;
                              return (
                                <div
                                  key={sfx.id}
                                  className={`flex items-center gap-2 p-2 rounded-lg border transition-all ${
                                    isSelected && isCatEnabled
                                      ? 'border-blue-500 bg-blue-50/40'
                                      : 'border-slate-200 bg-white hover:border-slate-300'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    title={`Preview ${sfx.name}`}
                                    aria-label={`Preview ${sfx.name}`}
                                    onClick={() => playSfxPreview(sfx.id, activeSfxPrefs.volume)}
                                    className="w-7 h-7 rounded-md bg-slate-900 hover:bg-blue-600 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                                  >
                                    <Play className="w-3 h-3 fill-current ml-0.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      playSfxPreview(sfx.id, activeSfxPrefs.volume);
                                      if (category === 'riser') {
                                        updateActiveSfxPrefs({
                                          enabled: true,
                                          riserEnabled: true,
                                          riserId: sfx.id,
                                        });
                                      } else if (category === 'whoosh') {
                                        updateActiveSfxPrefs({
                                          enabled: true,
                                          whooshEnabled: true,
                                          whooshId: sfx.id,
                                        });
                                      } else {
                                        updateActiveSfxPrefs({
                                          enabled: true,
                                          popEnabled: true,
                                          popId: sfx.id,
                                        });
                                      }
                                      notify(`${sfx.name} synced to highlights`);
                                    }}
                                    className="min-w-0 flex-1 text-left cursor-pointer"
                                  >
                                    <span className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-semibold text-slate-900 truncate">
                                        {sfx.name}
                                      </span>
                                      <span className="text-[10px] font-mono tabular-nums text-slate-500 shrink-0">
                                        {sfx.durationSec.toFixed(2)}s
                                      </span>
                                    </span>
                                    <span className="block text-[10.5px] text-slate-500 truncate">
                                      {sfx.description}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    title={`Inspect ${sfx.name} waveform`}
                                    aria-label={`Inspect ${sfx.name} waveform`}
                                    onClick={() => {
                                      setSfxModalInitialId(sfx.id);
                                      setSfxModalOpen(true);
                                    }}
                                    className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors shrink-0 cursor-pointer"
                                  >
                                    <Waves className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    {/* Live synced highlight cues list with manual nudge, mute & delete */}
                    {activeSfxPrefs.enabled && (
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-800">
                            Synced highlight cues ({activeSfxCues.length})
                          </span>
                          {Object.keys(activeSfxPrefs.cueOverrides ?? {}).length > 0 && (
                            <button
                              type="button"
                              onClick={resetSfxCueOverrides}
                              className="text-[10px] font-medium text-blue-600 hover:underline cursor-pointer"
                            >
                              Reset auto
                            </button>
                          )}
                        </div>
                        {activeSfxCues.length === 0 ? (
                          <p className="text-[11px] text-slate-500">
                            Add highlight words in the Captions tab or enable a sound category above.
                          </p>
                        ) : (
                          <div className="max-h-52 overflow-y-auto studio-scroll space-y-1 pr-0.5">
                            {activeSfxCues.map((cue) => {
                              const catMeta = SFX_CATEGORY_META[cue.category];
                              return (
                                <div
                                  key={cue.id}
                                  className={`flex items-center gap-1.5 py-1 px-1.5 rounded-md hover:bg-slate-50 text-[11px] ${
                                    cue.muted ? 'opacity-50' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setSeekSec(Math.max(0, cue.triggerSec))}
                                    className="font-mono tabular-nums text-blue-600 hover:underline shrink-0 cursor-pointer"
                                  >
                                    {formatTimecode(cue.triggerSec)}
                                  </button>
                                  <span className={`px-1 py-0.5 rounded border text-[9.5px] font-semibold shrink-0 ${
                                    cue.isCustom
                                      ? 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200'
                                      : catMeta.badgeClass
                                  }`}>
                                    {cue.isCustom ? 'Custom' : catMeta.shortLabel}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate text-slate-700">
                                    {cue.label}
                                  </span>
                                  <button
                                    type="button"
                                    title="Nudge -0.25s"
                                    aria-label="Nudge cue earlier"
                                    onClick={() => nudgeSfxCue(cue.id, -0.25)}
                                    className="p-0.5 text-slate-400 hover:text-slate-900 cursor-pointer shrink-0"
                                  >
                                    <ChevronLeft className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Nudge +0.25s"
                                    aria-label="Nudge cue later"
                                    onClick={() => nudgeSfxCue(cue.id, 0.25)}
                                    className="p-0.5 text-slate-400 hover:text-slate-900 cursor-pointer shrink-0"
                                  >
                                    <ChevronRight className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title={cue.muted ? 'Unmute cue' : 'Mute cue'}
                                    aria-label={cue.muted ? 'Unmute cue' : 'Mute cue'}
                                    onClick={() => toggleMuteSfxCue(cue.id)}
                                    className="p-0.5 text-slate-400 hover:text-amber-600 cursor-pointer shrink-0"
                                  >
                                    {cue.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Play ${cue.label}`}
                                    onClick={() => auditionCueNow(cue)}
                                    className="p-0.5 text-slate-500 hover:text-blue-600 cursor-pointer shrink-0"
                                  >
                                    <Play className="w-3 h-3 fill-current" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Delete cue"
                                    aria-label={`Delete ${cue.label}`}
                                    onClick={() => deleteSfxCue(cue.id)}
                                    className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Pro Audio Mastering */}
                  <div className="space-y-3 pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <AudioLines className="w-3.5 h-3.5 text-slate-500" />
                        Studio audio enhancement
                      </span>
                      <span className="text-[11px] text-slate-500">Zero extra hardware</span>
                    </div>
                    <FeatureHelpBanner guideId="audio_enhancement" compact />

                    <div className="space-y-2">
                      {AUDIO_PRESET_OPTIONS.map((preset) => {
                        const selected = (activeReel.captionStyle.audioPreset || 'studio_voice') === preset.id;
                        const barHeights =
                          preset.id === 'off'
                            ? [6, 6, 6, 6]
                            : preset.id === 'studio_voice'
                              ? [10, 18, 14, 20]
                              : preset.id === 'podcast_warm'
                                ? [16, 14, 18, 12]
                                : preset.id === 'crisp_broadcast'
                                  ? [8, 20, 16, 22]
                                  : [6, 12, 18, 14];
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              handleStyleChange({ audioPreset: preset.id });
                              notify(`Audio: ${preset.label}`);
                            }}
                            className={`w-full p-3 rounded-xl border text-left transition-all flex items-center gap-3 cursor-pointer ${
                              selected
                                ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600/20'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <span className="w-7 h-7 flex items-end justify-center gap-[3px] shrink-0 pb-0.5" aria-hidden="true">
                              {barHeights.map((h, i) => (
                                <span
                                  key={i}
                                  className={`w-[3px] rounded-full transition-colors ${
                                    selected ? 'bg-blue-600' : 'bg-slate-300'
                                  }`}
                                  style={{ height: `${h}px` }}
                                />
                              ))}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900">{preset.label}</span>
                                {preset.id !== 'off' && (
                                  <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                                    HPF {preset.highpassHz}Hz · +{preset.presenceDb}dB
                                  </span>
                                )}
                              </span>
                              <span className="block text-[11px] text-slate-500 mt-0.5">{preset.description}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-slate-500 truncate">{audioStatus || 'Applies live on playback'}</span>
                      <button
                        type="button"
                        disabled={isExportingWav}
                        onClick={() => void handleDownloadEnhancedAudio()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {isExportingWav ? 'Rendering...' : 'Mastered WAV'}
                      </button>
                    </div>
                  </div>

                  {/* Voice Dubbing */}
                  <div className="space-y-3 pt-4 border-t border-slate-100">
                    <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <Languages className="w-3.5 h-3.5 text-slate-500" />
                      Dub video & match your voice style
                    </span>
                    <FeatureHelpBanner guideId="audio_dubbing" compact />

                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-700 font-medium">
                          Optional voice reference sample
                        </span>
                        <div className="flex items-center gap-1.5">
                          {voiceSampleUrl && !isRecordingSample && (
                            <button
                              type="button"
                              onClick={handleClearVoiceSample}
                              className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRecordVoiceSample()}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                              isRecordingSample
                                ? 'bg-red-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {isRecordingSample ? <Square className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                            {isRecordingSample ? 'Stop' : 'Record'}
                          </button>
                        </div>
                      </div>
                      {voiceSampleUrl && (
                        <audio src={voiceSampleUrl} controls className="w-full h-8" />
                      )}
                      {matchedDubStyle ? (
                        <p className="text-[11px] text-emerald-700 font-medium">
                          Matched style: {matchedDubStyle}
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          {voiceSampleUrl
                            ? 'Reference recorded — we will analyze your pacing, energy, and tone when generating the dub.'
                            : 'Record 5–10s of your voice so AI matches your pacing, energy, and tone with the selected studio voice.'}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-xs font-medium text-slate-600">Target language</span>
                        <select
                          value={dubLangCode}
                          onChange={(e) => setDubLangCode(e.target.value)}
                          className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                        >
                          {DUB_LANGUAGES.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-xs font-medium text-slate-600">Voice persona</span>
                        <select
                          value={dubVoice}
                          onChange={(e) => setDubVoice(e.target.value)}
                          className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                        >
                          {DUB_VOICES.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label} — {v.tone}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block">
                      <span className="text-xs font-medium text-slate-600">Delivery style</span>
                      <input
                        type="text"
                        value={dubTone}
                        onChange={(e) => setDubTone(e.target.value.slice(0, 120))}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </label>

                    <button
                      type="button"
                      disabled={isDubbing}
                      onClick={() => void handleDubReel()}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Languages className="w-4 h-4" />
                      {isDubbing ? 'Translating & dubbing...' : 'Generate dubbed audio & captions'}
                    </button>

                    {dubError && <p className="text-xs text-red-600 font-medium">{dubError}</p>}
                    {dubSuccess && <p className="text-xs text-emerald-700 font-medium">{dubSuccess}</p>}

                    {activeReel.dubbedAudioUrl && (
                      <div className="pt-2 space-y-2">
                        <audio src={activeReel.dubbedAudioUrl} controls className="w-full h-9" />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!activeReel.dubbedAudioUrl) return;
                            try {
                              const res = await fetch(activeReel.dubbedAudioUrl);
                              const wavBlob = await res.blob();
                              const name = `${activeReel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-dubbed.wav`;
                              await stageAndDownloadBlob(wavBlob, name);
                              notify('Dubbed WAV ready to save');
                            } catch {
                              notify('Could not prepare dubbed WAV for download.');
                            }
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download dubbed WAV
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: Clip & Schedule */}
              {rightTab === 'schedule' && (
                <div className="space-y-4">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-600">Reel title</span>
                    <input
                      type="text"
                      value={activeReel.title}
                      onChange={(e) =>
                        void onUpdateReel({ ...activeReel, title: e.target.value.slice(0, 140) })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                  </label>

                  <label className="block">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">Opening hook</span>
                      <button
                        type="button"
                        onClick={() => {
                          setRightTab('captions');
                          void handleGenerateHooks();
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        Generate AI hooks
                      </button>
                    </span>
                    <input
                      type="text"
                      value={activeReel.hook}
                      onChange={(e) =>
                        void onUpdateReel({ ...activeReel, hook: e.target.value.slice(0, 240) })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                  </label>

                  {/* AI Social Post Copy & Hashtags */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                          AI post copy &amp; hashtags
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Generate platform-ready caption, title ideas, and niche hashtags.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isGeneratingCopy}
                        onClick={() => void handleGenerateSocialCopy()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 shrink-0"
                      >
                        {isGeneratingCopy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        {isGeneratingCopy ? 'Writing...' : socialCopyResult ? 'Rewrite' : 'Write copy'}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'punchy', label: 'Punchy' },
                          { id: 'educational', label: 'Educational' },
                          { id: 'story', label: 'Story' },
                          { id: 'bold', label: 'Bold' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setCopyTone(t.id)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer transition-colors ${
                            copyTone === t.id
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {socialCopyError && (
                      <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                        {socialCopyError}
                      </p>
                    )}

                    {socialCopyResult && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-200/80">
                        <div className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-2">
                          <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                            {socialCopyResult.postCaption}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                void onUpdateReel({
                                  ...activeReel,
                                  description: socialCopyResult.postCaption.slice(0, 1200),
                                });
                                notify('Applied AI post caption');
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer"
                            >
                              Use caption
                            </button>
                            {socialCopyResult.hashtags.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const combined = `${socialCopyResult.postCaption}\n\n${socialCopyResult.hashtags.join(' ')}`;
                                  void onUpdateReel({
                                    ...activeReel,
                                    description: combined.slice(0, 1200),
                                  });
                                  notify('Applied caption + hashtags');
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                              >
                                Use with hashtags
                              </button>
                            )}
                          </div>
                        </div>

                        {socialCopyResult.hashtags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {socialCopyResult.hashtags.map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => handleAppendHashtag(tag)}
                                className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                              >
                                + {tag}
                              </button>
                            ))}
                          </div>
                        )}

                        {socialCopyResult.titleOptions.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Title ideas
                            </span>
                            {socialCopyResult.titleOptions.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => {
                                  void onUpdateReel({ ...activeReel, title: opt.slice(0, 140) });
                                  notify('Updated reel title');
                                }}
                                className="w-full text-left px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-white border border-slate-200 text-slate-800 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        )}

                        {socialCopyResult.bestTimeTip && (
                          <p className="text-[11px] text-slate-500 italic">
                            {socialCopyResult.bestTimeTip}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <label className="block">
                    <span className="text-xs font-medium text-slate-600">Social post caption</span>
                    <textarea
                      rows={3}
                      value={activeReel.description}
                      onChange={(e) =>
                        void onUpdateReel({
                          ...activeReel,
                          description: e.target.value.slice(0, 1200),
                        })
                      }
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="text-xs font-medium text-slate-600">Scheduled date</span>
                      <input
                        type="date"
                        value={activeReel.scheduledDate}
                        onChange={(e) =>
                          void onUpdateReel({ ...activeReel, scheduledDate: e.target.value })
                        }
                        className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-slate-600">Publish time</span>
                      <input
                        type="time"
                        value={activeReel.scheduledTime}
                        onChange={(e) =>
                          void onUpdateReel({ ...activeReel, scheduledTime: e.target.value })
                        }
                        className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    </label>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-600 mb-2">
                      Destination platforms
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(PLATFORM_META) as SocialPlatform[]).map((p) => {
                        const checked = activeReel.platforms.includes(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => togglePlatform(p)}
                            className={`flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                              checked
                                ? 'border-blue-600 bg-blue-50/40 text-blue-700'
                                : 'border-slate-200 text-slate-600'
                            }`}
                          >
                            <span>{PLATFORM_META[p].label}</span>
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
                    {confirmSingleDelete ? (
                      <>
                        <span className="text-xs text-slate-600 mr-auto">Delete this reel permanently?</span>
                        <button
                          type="button"
                          onClick={() => setConfirmSingleDelete(false)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onDeleteReel(activeReel.id);
                            setConfirmSingleDelete(false);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                        >
                          Confirm delete
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSingleDelete(true)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete reel
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Drag to adjust right panel height"
              title="Drag vertically to resize panel height"
              onPointerDown={(e) => {
                e.preventDefault();
                const currentPx =
                  rightPanelHeight === 'auto'
                    ? (e.currentTarget.previousElementSibling as HTMLElement | null)?.getBoundingClientRect().height || 660
                    : rightPanelHeight;
                rightPanelDragRef.current = { y: e.clientY, height: currentPx };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!rightPanelDragRef.current) return;
                const deltaY = e.clientY - rightPanelDragRef.current.y;
                changeRightPanelHeight(rightPanelDragRef.current.height + deltaY);
              }}
              onPointerUp={(e) => {
                if (!rightPanelDragRef.current) return;
                rightPanelDragRef.current = null;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // ignore release error
                }
              }}
              onPointerCancel={() => {
                rightPanelDragRef.current = null;
              }}
              className="py-1.5 border-t border-slate-100 bg-slate-50/70 hover:bg-slate-100 flex items-center justify-center gap-1.5 text-[10px] font-medium text-slate-400 hover:text-slate-600 cursor-ns-resize touch-none select-none transition-colors"
            >
              <GripHorizontal className="w-4 h-3.5" />
              <span>Drag to adjust height</span>
            </div>
          </section>
          </div>

          {/* Full-Width Docked or Draggable Floating Premiere-Style Multi-Track Timeline */}
          {timelineFloating && <div className="h-56" aria-hidden="true" />}
          <div
            ref={timelineContainerRef}
            style={
              timelineFloating
                ? {
                    left: timelineFloatPos ? `${timelineFloatPos.left}px` : '16px',
                    top: timelineFloatPos ? `${timelineFloatPos.top}px` : undefined,
                    bottom: timelineFloatPos ? undefined : '16px',
                  }
                : undefined
            }
            className={
              timelineFloating
                ? 'fixed z-40 w-[min(1240px,calc(100vw-24px))] shadow-[0_24px_64px_-12px_rgba(15,23,42,0.35)] rounded-2xl ring-1 ring-slate-900/15'
                : 'w-full'
            }
          >
            <StudioTimeline
              startSec={activeReel.startSec || 0}
              durationSec={activeReel.durationSec || 30}
              currentTimeSec={currentPlaySec}
              isPlaying={previewPlaying}
              onTogglePlay={() => setPlayToggleSeq((n) => n + 1)}
              showCaptions={showActiveCaptions}
              onToggleCaptions={() => handleToggleReelCaptions(activeReel.id, !showActiveCaptions)}
              captions={activeReel.captions}
              sfxCues={activeSfxCues}
              sfxEnabled={activeSfxPrefs.enabled}
              brollClips={activeBrollClips}
              videoClips={timelineSeq.videoClips}
              audioClips={timelineSeq.audioClips}
              mainReelOffsetSec={mainReelOffsetSec}
              mainReelTitle={activeReel.title}
              showV1={showV1Track}
              showV2={showV2Track}
              showA1={showA1Track}
              onToggleTrackVisible={handleToggleTrackVisible}
              onUpdateMainReelOffset={handleUpdateMainReelOffset}
              onUpdateMainReelDuration={handleUpdateMainReelDuration}
              onUpdateBrollClip={handleUpdateBrollClip}
              onDeleteBrollClip={handleDeleteBrollClip}
              selectedCueId={selectedTimelineCueId}
              selectedVideoClipId={selectedVideoClipId}
              selectedAudioClipId={selectedAudioClipId}
              selectedCaptionIdx={selectedCaptionIdx}
              sfxOptions={timelineSfxOptions}
              onSeek={(sec) => setSeekSec(sec)}
              onSelectCue={setSelectedTimelineCueId}
              onSelectVideoClip={setSelectedVideoClipId}
              onSelectAudioClip={setSelectedAudioClipId}
              onSelectCaption={setSelectedCaptionIdx}
              onUpdateCaption={handleCaptionEdit}
              onDeleteCaption={handleDeleteCaptionLine}
              onAddCaption={handleAddCaptionLine}
              onAddMediaFiles={(files, atSec) => void handleAddTimelineMediaFiles(files, atSec)}
              onAddBlankScene={handleAddBlankScene}
              onOpenStockMedia={() => {
                setBrollOpen(true);
                if (brollLibrary.length === 0 && !isSearchingStock) {
                  void handleSearchFreeStock(deriveStockSeedQuery(), 'all');
                }
              }}
              onUpdateVideoClip={handleUpdateVideoClip}
              onDeleteVideoClip={handleDeleteVideoClip}
              onDuplicateVideoClip={handleDuplicateVideoClip}
              onReorderVideoClip={handleReorderVideoClip}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onUpdateAudioClip={handleUpdateAudioClip}
              onDeleteAudioClip={handleDeleteAudioClip}
              onAuditionCue={auditionCueNow}
              onChangeCueSfx={changeSfxCueEffect}
              onNudgeCue={nudgeSfxCue}
              onToggleMuteCue={toggleMuteSfxCue}
              onDeleteCue={deleteSfxCue}
              onToggleAllSfx={handleToggleAllSfx}
              isHidden={timelineHidden}
              onToggleHide={toggleTimelineHidden}
              heightScale={timelineHeightScale}
              onChangeHeightScale={changeTimelineHeightScale}
              isFloating={timelineFloating}
              onToggleFloat={toggleTimelineFloating}
              onDragBarPointerDown={handleTimelineFloatPointerDown}
              onDragBarPointerMove={handleTimelineFloatPointerMove}
              onDragBarPointerUp={handleTimelineFloatPointerUp}
            />
          </div>
        </div>
      )}

      <SfxWaveformModal
        open={sfxModalOpen}
        initialSfxId={sfxModalInitialId}
        prefs={activeSfxPrefs}
        customSfxList={customSfxList}
        customSfxBlobs={customSfxBlobs}
        onUploadCustomSfx={handleUploadCustomSfx}
        onDeleteCustomSfx={handleDeleteCustomSfx}
        onClose={() => setSfxModalOpen(false)}
        onUpdatePrefs={updateActiveSfxPrefs}
        onNotify={notify}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        canUndo={undoStackRef.current.length > 0}
        canRedo={redoStackRef.current.length > 0}
        onUndo={handleUndoEdit}
        onRedo={handleRedoEdit}
      />
    </div>
  );
}
