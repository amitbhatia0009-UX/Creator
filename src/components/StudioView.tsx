import React, { useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AudioLines,
  BookmarkPlus,
  Check,
  Download,
  FileAudio,
  Film,
  Languages,
  Maximize2,
  Mic,
  Plus,
  Scissors,
  Send,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
  Wand2,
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
import { buildSrtContent, clampNumber, formatTimecode } from '../lib/validation';
import { extractAudioBase64 } from '../lib/audioExtract';
import { renderEnhancedWav } from '../lib/audioMaster';
import { ReelCanvasPreview } from './ReelCanvasPreview';
import { STUDIO_MEDIA } from '../data/seedData';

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
}

const PRESET_OPTIONS: Array<{ id: CaptionPreset; label: string }> = [
  { id: 'highlight_active', label: 'Highlight word' },
  { id: 'clean_box', label: 'Clean box' },
  { id: 'bold_outline', label: 'Bold outline' },
  { id: 'minimal_shadow', label: 'Minimal shadow' },
];

const TEXT_SWATCHES = ['#FFFFFF', '#F8FAFC', '#FEF08A', '#E2E8F0'];
const ACCENT_SWATCHES = ['#2563EB', '#3B82F6', '#0F172A', '#16A34A', '#D97706', '#DC2626'];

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
}: StudioViewProps) {
  const activeReel = useMemo(
    () => reels.find((r) => r.id === activeReelId) ?? reels[0] ?? null,
    [reels, activeReelId]
  );

  const [rightTab, setRightTab] = useState<'style' | 'reframe' | 'captions' | 'audio' | 'schedule'>('style');
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [seekSec, setSeekSec] = useState<number | null>(null);
  const [currentPlaySec, setCurrentPlaySec] = useState(0);

  // Source long-video importer state
  const [sourceOpen, setSourceOpen] = useState(reels.length === 0);
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceTranscript, setSourceTranscript] = useState('');
  const [sourceDuration, setSourceDuration] = useState(600);
  const [targetReelCount, setTargetReelCount] = useState(3);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [studioNotice, setStudioNotice] = useState('');
  const [studioError, setStudioError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');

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
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (msg: string) => {
    setSaveMessage(msg);
    window.setTimeout(() => setSaveMessage(''), 2600);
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

  const handleVideoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setStudioError('');
    setStudioNotice('');
    setUploadedFileName(file.name);
    if (!sourceTitle.trim()) {
      setSourceTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }

    const objectUrl = URL.createObjectURL(file);
    setUploadedVideoUrl(objectUrl);

    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setSourceDuration(Math.round(probe.duration));
      }
    };
    probe.src = objectUrl;

    setIsTranscribing(true);
    setStudioNotice('Extracting audio track and transcribing speech...');
    try {
      const { audioBase64, mimeType, durationSec } = await extractAudioBase64(file, 45);
      if (durationSec > 0) setSourceDuration(durationSec);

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
      setStudioNotice('Automatic transcript ready. Click Generate reels to create polished clips.');
    } catch (error) {
      setStudioError(
        error instanceof Error
          ? `${error.message} You can also paste or edit the transcript below.`
          : 'Audio transcription unavailable. You can paste the transcript below.'
      );
      setStudioNotice('');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleGenerateReels = async () => {
    setStudioError('');
    setStudioNotice('');
    if (sourceTranscript.trim().length < 15) {
      setStudioError('Upload a video with speech or paste a transcript (at least 15 characters) first.');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await fetch('/api/ai/generate-reels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: sourceTitle.trim() || 'Untitled Long Video',
          transcript: sourceTranscript.trim(),
          durationSec: sourceDuration,
          targetCount: targetReelCount,
          monthKey: activeMonthKey,
        }),
      });
      const data = (await res.json()) as {
        reels?: Array<{
          title: string;
          hook: string;
          description: string;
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
      const project: LongVideoProject = {
        id: projectId,
        ownerId,
        title: sourceTitle.trim() || 'Untitled Long Video',
        sourceType: uploadedVideoUrl ? 'upload' : 'transcript',
        durationSec: sourceDuration,
        transcript: sourceTranscript.trim().slice(0, 14000),
        thumbnailUrl: STUDIO_MEDIA.longVideoThumb,
        reelCount: data.reels.length,
        localVideoUrl: uploadedVideoUrl || undefined,
      };

      const fallbackThumbs = [
        STUDIO_MEDIA.founderReel,
        STUDIO_MEDIA.workshopReel,
        STUDIO_MEDIA.deskReel,
        STUDIO_MEDIA.keynoteReel,
      ];

      const [yearStr, monthStr] = activeMonthKey.split('-');
      const maxDay = new Date(Number(yearStr), Number(monthStr), 0).getDate();

      const generatedReels: ReelRecord[] = data.reels.map((item, idx) => {
        const start = Math.max(0, Math.round(item.startSec || idx * 45));
        const end = Math.max(start + 20, Math.min(sourceDuration, Math.round(item.endSec || start + 35)));
        const dur = Math.max(10, end - start);
        const day = String(clampNumber(Number(item.suggestedDay || 5 + idx * 6), 1, maxDay)).padStart(2, '0');
        const validPlatforms = (item.recommendedPlatforms || ['instagram'])
          .filter((p): p is SocialPlatform =>
            ['instagram', 'youtube', 'tiktok', 'linkedin'].includes(p)
          )
          .slice(0, 4);

        const cleanedCaptions = (item.captions || []).slice(0, 40).map((seg, cIdx) => ({
          startSec: Number(clampNumber(Number(seg.startSec ?? cIdx * 4), 0, dur - 0.5).toFixed(1)),
          endSec: Number(clampNumber(Number(seg.endSec ?? (cIdx + 1) * 4), 0.5, dur).toFixed(1)),
          text: String(seg.text || '...').slice(0, 220),
          emphasisWord: String(seg.emphasisWord || '').slice(0, 40),
        }));

        return {
          id: `reel_${Date.now()}_${idx}`,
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
                fitMode: 'cover',
                focalX: 50,
                focalY: 45,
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
          localVideoUrl: uploadedVideoUrl || undefined,
        };
      });

      await onCreateGeneratedBatch(project, generatedReels);
      setSourceOpen(false);
      setStudioNotice(`Created ${generatedReels.length} polished reels with animated captions.`);
    } catch (error) {
      setStudioError(error instanceof Error ? error.message : 'Failed to generate reels.');
    } finally {
      setIsGenerating(false);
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
      const validPresets: CaptionPreset[] = ['clean_box', 'bold_outline', 'highlight_active', 'minimal_shadow'];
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
    const lastEnd = activeReel.captions[activeReel.captions.length - 1]?.endSec ?? 0;
    const startSec = Math.min(lastEnd, activeReel.durationSec - 1);
    const endSec = Math.min(activeReel.durationSec, startSec + 4);
    void onUpdateReel({
      ...activeReel,
      captions: [
        ...activeReel.captions,
        { startSec: Number(startSec.toFixed(1)), endSec: Number(endSec.toFixed(1)), text: 'New caption line', emphasisWord: '' },
      ],
    });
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
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        if (voiceSampleUrl) URL.revokeObjectURL(voiceSampleUrl);
        setVoiceSampleUrl(URL.createObjectURL(blob));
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

  const handleDubReel = async () => {
    if (!activeReel) return;
    const langMeta = DUB_LANGUAGES.find((l) => l.code === dubLangCode) ?? DUB_LANGUAGES[0];
    setIsDubbing(true);
    setDubError('');
    setDubSuccess('');
    try {
      const res = await fetch('/api/ai/dub-reel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captions: activeReel.captions,
          targetLanguage: langMeta.label,
          languageCode: langMeta.code,
          voice: dubVoice,
          speakingStyle: dubTone,
        }),
      });
      const data = (await res.json()) as {
        dubbedCaptions?: CaptionSegment[];
        audioBase64?: string;
        mimeType?: string;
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
      setDubSuccess(`Dubbed in ${langMeta.label} (${dubVoice}). Press Play to preview.`);
    } catch (error) {
      setDubError(error instanceof Error ? error.message : 'Dubbing failed.');
    } finally {
      setIsDubbing(false);
    }
  };

  const handleDownloadEnhancedAudio = async () => {
    if (!activeReel?.localVideoUrl) {
      setAudioStatus('Upload a video file first to download its mastered WAV track.');
      return;
    }
    setIsExportingWav(true);
    setAudioStatus('Mastering audio track...');
    try {
      const blob = await renderEnhancedWav(
        activeReel.localVideoUrl,
        activeReel.captionStyle.audioPreset || 'studio_voice'
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeReel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36) || 'audio'}-mastered.wav`;
      a.click();
      URL.revokeObjectURL(url);
      setAudioStatus('Downloaded studio-mastered WAV.');
    } catch (error) {
      setAudioStatus(error instanceof Error ? error.message : 'Audio export failed.');
    } finally {
      setIsExportingWav(false);
    }
  };

  const handleDownloadSrt = () => {
    if (!activeReel) return;
    const blob = new Blob([buildSrtContent(activeReel)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeReel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'captions'}.srt`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Downloaded .srt captions');
  };

  const togglePlatform = (platform: SocialPlatform) => {
    if (!activeReel) return;
    const exists = activeReel.platforms.includes(platform);
    const next = exists
      ? activeReel.platforms.filter((p) => p !== platform)
      : [...activeReel.platforms, platform].slice(0, 4);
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

  return (
    <div className="space-y-5">
      {/* Studio Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Reel studio</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {projects.length > 0
              ? `${projects[0].title} · ${reels.length} ready clips`
              : 'Turn any long video into polished, captioned, multi-platform reels.'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSourceOpen((o) => !o)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            {sourceOpen ? 'Hide importer' : 'Import long video'}
          </button>
          <button
            type="button"
            onClick={onOpenThumbnails}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            YouTube thumbnail
          </button>
          {activeReel && (
            <button
              type="button"
              onClick={handleDownloadSrt}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              SRT
            </button>
          )}
        </div>
      </div>

      {/* Long Video Importer */}
      {sourceOpen && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Convert long video into polished reels</h2>
              <p className="text-sm text-slate-600">
                Upload an MP4/MOV/WebM file for automatic transcription, or paste your script below.
              </p>
            </div>
            <span className="text-xs text-slate-500">
              Auto-reframe · Animated captions · Pro audio
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,audio/*"
                onChange={handleVideoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-36 border border-dashed border-slate-300 rounded-xl bg-slate-50/70 hover:bg-slate-100/70 transition-colors flex flex-col items-center justify-center gap-2 px-4 text-center cursor-pointer"
              >
                {uploadedFileName ? (
                  <>
                    <Film className="w-6 h-6 text-blue-600" />
                    <span className="text-sm font-medium text-slate-900 truncate max-w-full">
                      {uploadedFileName}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {formatTimecode(sourceDuration)} · Click to replace
                    </span>
                  </>
                ) : (
                  <>
                    <FileAudio className="w-6 h-6 text-slate-500" />
                    <span className="text-sm font-medium text-slate-800">Upload long video</span>
                    <span className="text-xs text-slate-500">MP4, MOV, WebM, or audio</span>
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Length (sec)</span>
                  <input
                    type="number"
                    min={30}
                    max={14400}
                    value={sourceDuration}
                    onChange={(e) => setSourceDuration(clampNumber(Number(e.target.value), 30, 14400))}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600">Reels count</span>
                  <select
                    value={targetReelCount}
                    onChange={(e) => setTargetReelCount(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                  >
                    <option value={2}>2 reels</option>
                    <option value={3}>3 reels</option>
                    <option value={4}>4 reels</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="lg:col-span-8 space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Source video title</span>
                <input
                  type="text"
                  value={sourceTitle}
                  onChange={(e) => setSourceTitle(e.target.value)}
                  placeholder="e.g., Founder Q&A: Scaling Product Teams Without Burnout"
                  className="mt-1 w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600">
                  Transcript {isTranscribing ? '(transcribing...)' : ''}
                </span>
                <textarea
                  rows={4}
                  value={sourceTranscript}
                  onChange={(e) => setSourceTranscript(e.target.value)}
                  placeholder="Upload a video to transcribe automatically, or paste your transcript notes..."
                  className="mt-1 w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 resize-y"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs">
                  {studioError && <span className="text-red-600 font-medium">{studioError}</span>}
                  {!studioError && studioNotice && (
                    <span className="text-blue-700 font-medium">{studioNotice}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceTitle('How Small Creative Teams Win With Editorial Cadence');
                      setSourceTranscript(
                        'Every creator thinks they need to film every single day to stay visible. In reality, publishing rushed clips hurts retention faster than taking a quiet week. When we record one thoughtful 20-minute session per week, pull four crisp insights, and burn clean captions into each vertical cut, our watch rate jumps from 38% to 72%. Your audience feels the respect you put into clarity and pacing.'
                      );
                      setSourceDuration(1200);
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Fill sample
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating || isTranscribing}
                    onClick={handleGenerateReels}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <Wand2 className="w-4 h-4" />
                    {isGenerating ? 'Generating...' : 'Generate reels'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* No-Code AI Editor Bar */}
      {activeReel && (
        <section className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunAiEditor();
            }}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2.5"
          >
            <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
            <input
              type="text"
              value={aiCommand}
              onChange={(e) => setAiCommand(e.target.value)}
              placeholder="Ask AI editor anything — e.g., “Tighten hook, remove filler words, add bounce captions”"
              className="flex-1 min-w-[200px] text-sm bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isAiEditing}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAiEditing ? 'Editing...' : 'Apply edit'}
            </button>
            <button
              type="button"
              disabled={isAiEditing}
              onClick={() => void handleRunAiEditor('Auto-polish this reel for maximum watch retention, clean captions, energetic animation, and studio voice audio.')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Auto-polish
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_AI_PROMPTS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={isAiEditing}
                  onClick={() => void handleRunAiEditor(chip)}
                  className="text-slate-500 hover:text-blue-700 transition-colors cursor-pointer"
                >
                  {chip}
                  <span aria-hidden="true" className="ml-1.5 text-slate-300">·</span>
                </button>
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
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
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
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Scissors className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900">No reels yet</h2>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            Upload a long video or paste a transcript above to automatically generate polished reels.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Clips List with Multi-Select & Delete */}
          <aside className="xl:col-span-3 space-y-2.5">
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
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white">
                <span className="text-xs font-medium text-slate-700 tabular-nums">
                  {selectedIds.size} selected
                </span>
                {selectedIds.size > 0 && (
                  confirmBulkDelete ? (
                    <div className="flex items-center gap-1.5">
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
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )
                )}
              </div>
            )}

            <div className="space-y-2 max-h-[680px] overflow-y-auto pr-1">
              {reels.map((clip) => {
                const isActive = clip.id === activeReel.id;
                const isChecked = selectedIds.has(clip.id);
                const statusInfo = STATUS_META[clip.status];
                return (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() =>
                      selectMode ? toggleSelectReel(clip.id) : onSelectReel(clip.id)
                    }
                    className={`w-full text-left flex gap-3 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      selectMode && isChecked
                        ? 'bg-red-50/40 border-red-400'
                        : isActive && !selectMode
                          ? 'bg-white border-blue-600'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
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
                    <img
                      src={clip.thumbnailUrl}
                      alt={clip.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-20 rounded-md object-cover shrink-0 bg-slate-900"
                    />
                    <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
                      <p className="text-sm font-medium text-slate-900 line-clamp-2 leading-snug">
                        {clip.title}
                      </p>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
                        <span className="font-mono tabular-nums">{formatTimecode(clip.durationSec)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={statusInfo.textClass}>{statusInfo.label.split(' ')[0]}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Center: Multi-Format Live Preview */}
          <div className="xl:col-span-4 flex flex-col items-center bg-white border border-slate-200 rounded-xl p-6">
            <div className="w-full flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className={`${STATUS_META[activeReel.status].textClass} font-medium`}>
                  {STATUS_META[activeReel.status].label}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activeReel.captionStyle.aspectRatio || '9:16'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowSafeZones((s) => !s)}
                className={`text-xs font-medium cursor-pointer ${
                  showSafeZones ? 'text-blue-600' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {showSafeZones ? 'Hide guides' : 'Safe guides'}
              </button>
            </div>

            <ReelCanvasPreview
              reel={activeReel}
              showSafeZones={showSafeZones}
              onTimeUpdate={setCurrentPlaySec}
              externalSeekSec={seekSec}
              enableExport
            />

            {activeReel.status !== 'published' && (
              <div className="w-full mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 truncate">
                  {saveMessage || 'Changes saved automatically'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void onSubmitForApproval(activeReel.id);
                    notify('Sent to approvals queue');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {activeReel.status === 'pending_approval' ? 'In review' : 'Send for approval'}
                </button>
              </div>
            )}
          </div>

          {/* Right: 5-Tab Creator Controls */}
          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center gap-1 p-1.5 border-b border-slate-200 bg-slate-50/70 overflow-x-auto">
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
                  className={`flex-1 py-2 px-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    rightTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-5 sm:p-6 space-y-6 max-h-[650px] overflow-y-auto">
              {/* TAB 1: Font, Size, Placement, Animation, Watermark */}
              {rightTab === 'style' && (
                <>
                  {/* Caption Animation Picker */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-slate-800">Caption animation</span>
                      <span className="text-xs text-slate-500">
                        {CAPTION_ANIMATION_OPTIONS.find((a) => a.id === (activeReel.captionStyle.animation || 'pop'))?.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {CAPTION_ANIMATION_OPTIONS.map((anim) => {
                        const selected = (activeReel.captionStyle.animation || 'pop') === anim.id;
                        return (
                          <button
                            key={anim.id}
                            type="button"
                            onClick={() => handleStyleChange({ animation: anim.id })}
                            className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              selected
                                ? 'border-blue-600 bg-blue-50/40'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <span className="block text-xs font-semibold text-slate-900">{anim.label}</span>
                            <span className="block text-[11px] text-slate-500 mt-0.5">{anim.description}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Font Style Picker */}
                  <div className="pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <Type className="w-3.5 h-3.5 text-slate-500" />
                        Font style
                      </span>
                      <span className="text-xs text-slate-500">
                        {CAPTION_FONT_OPTIONS.find((f) => f.value === activeReel.captionStyle.fontFamily)?.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {CAPTION_FONT_OPTIONS.map((font) => {
                        const selected = activeReel.captionStyle.fontFamily === font.value;
                        return (
                          <button
                            key={font.label}
                            type="button"
                            onClick={() => handleStyleChange({ fontFamily: font.value })}
                            className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              selected
                                ? 'border-blue-600 bg-blue-50/40'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <span
                              className="block text-lg leading-tight text-slate-900 truncate"
                              style={{ fontFamily: font.value }}
                            >
                              {font.sample}
                            </span>
                            <span className="block text-[11px] text-slate-500 mt-0.5 truncate">
                              {font.label}
                            </span>
                          </button>
                        );
                      })}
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

                  {/* Treatment & Colors & Watermark */}
                  <div className="pt-4 border-t border-slate-100 space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                      {PRESET_OPTIONS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleStyleChange({ preset: preset.id })}
                          className={`py-2 px-3 text-xs font-medium rounded-lg border text-left cursor-pointer ${
                            activeReel.captionStyle.preset === preset.id
                              ? 'border-blue-600 bg-blue-50/40 text-blue-700'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="block text-xs font-medium text-slate-600 mb-2">Text color</span>
                        <div className="flex items-center gap-2">
                          {TEXT_SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => handleStyleChange({ textColor: hex })}
                              className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer ${
                                activeReel.captionStyle.textColor === hex ? 'border-blue-600 ring-2 ring-blue-100' : 'border-slate-300'
                              }`}
                              style={{ backgroundColor: hex }}
                            >
                              {activeReel.captionStyle.textColor === hex && <Check className="w-3 h-3 text-slate-900" />}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <span className="block text-xs font-medium text-slate-600 mb-2">Accent</span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {ACCENT_SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => handleStyleChange({ accentColor: hex })}
                              className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
                                activeReel.captionStyle.accentColor === hex ? 'ring-2 ring-offset-1 ring-blue-500' : ''
                              }`}
                              style={{ backgroundColor: hex }}
                            >
                              {activeReel.captionStyle.accentColor === hex && <Check className="w-3 h-3 text-white" />}
                            </button>
                          ))}
                        </div>
                      </div>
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
                </>
              )}

              {/* TAB 2: Multi-Platform Resize + One-Click Brand Templates */}
              {rightTab === 'reframe' && (
                <div className="space-y-6">
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <Maximize2 className="w-3.5 h-3.5 text-slate-500" />
                      <span className="text-xs font-semibold text-slate-800">Resize for any platform</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {ASPECT_RATIO_OPTIONS.map((opt) => {
                        const selected = (activeReel.captionStyle.aspectRatio || '9:16') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleStyleChange({ aspectRatio: opt.id })}
                            className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                              selected
                                ? 'border-blue-600 bg-blue-50/40'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <span className="block text-xs font-semibold text-slate-900">{opt.label}</span>
                            <span className="block text-[11px] text-slate-500 mt-0.5">{opt.platforms}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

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
                            (activeReel.captionStyle.fitMode || 'cover') === m.id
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
                          className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">{tpl.name}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {tpl.captionStyle.aspectRatio || '9:16'} · {tpl.captionStyle.animation || 'pop'} · {tpl.handle || 'No handle'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                handleStyleChange({ ...tpl.captionStyle, brandWatermark: tpl.handle || tpl.captionStyle.brandWatermark });
                                notify(`Applied ${tpl.name}`);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 cursor-pointer"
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
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Timed captions ({activeReel.captions.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddCaptionLine}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add line
                    </button>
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
                          <input
                            type="text"
                            value={seg.text}
                            onChange={(e) => handleCaptionEdit(idx, { text: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md bg-white text-slate-900"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 4: Pro Audio Enhancement + Voice Dubbing */}
              {rightTab === 'audio' && (
                <div className="space-y-6">
                  {/* Pro Audio Mastering */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <AudioLines className="w-3.5 h-3.5 text-slate-500" />
                        Studio audio enhancement
                      </span>
                      <span className="text-[11px] text-slate-500">Zero extra hardware</span>
                    </div>

                    <div className="space-y-2">
                      {AUDIO_PRESET_OPTIONS.map((preset) => {
                        const selected = (activeReel.captionStyle.audioPreset || 'studio_voice') === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              handleStyleChange({ audioPreset: preset.id });
                              notify(`Audio: ${preset.label}`);
                            }}
                            className={`w-full p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                              selected
                                ? 'border-blue-600 bg-blue-50/40'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-900">{preset.label}</span>
                              {preset.id !== 'off' && (
                                <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                                  HPF {preset.highpassHz}Hz · +{preset.presenceDb}dB
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">{preset.description}</p>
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

                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-700 font-medium">
                          Optional voice reference sample
                        </span>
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
                      {voiceSampleUrl && (
                        <audio src={voiceSampleUrl} controls className="w-full h-8" />
                      )}
                      <p className="text-[11px] text-slate-500">
                        Matches speaking pacing with your selected natural studio voice profile below.
                      </p>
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
                        <a
                          href={activeReel.dubbedAudioUrl}
                          download={`${activeReel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-dubbed.wav`}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download dubbed WAV
                        </a>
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
          </section>
        </div>
      )}
    </div>
  );
}
