export type FeatureGuideId =
  | 'view_studio'
  | 'view_downloads'
  | 'view_saved'
  | 'view_calendar'
  | 'view_approvals'
  | 'view_analytics'
  | 'view_thumbnails'
  | 'view_platforms'
  | 'tab_style'
  | 'tab_reframe'
  | 'tab_captions'
  | 'tab_audio'
  | 'tab_schedule'
  | 'studio_importer'
  | 'studio_chapters'
  | 'studio_variations'
  | 'studio_broll'
  | 'audio_enhancement'
  | 'audio_dubbing';

export interface FeatureGuide {
  id: FeatureGuideId;
  category: 'Workspace' | 'Studio tabs' | 'Audio & AI';
  title: string;
  summary: string;
  steps: string[];
  tip?: string;
}

export const FEATURE_GUIDES: Record<FeatureGuideId, FeatureGuide> = {
  view_studio: {
    id: 'view_studio',
    category: 'Workspace',
    title: 'Reel Studio',
    summary: 'Turn long videos, audio files, or YouTube links into captioned short-form reels.',
    steps: [
      'Click "Import long video" to upload a video/MP3, paste a YouTube link, or add a transcript.',
      'Select a clip from the left reel queue to preview it, scrub the timeline, or adjust start and duration.',
      'Use the right-hand tabs (Style, Reframe, Captions, Audio, Publish) to customize your reel and export it.',
    ],
    tip: 'Click any SFX pin on the timeline below the preview to change its sound, nudge timing, mute, or delete it.',
  },
  studio_importer: {
    id: 'studio_importer',
    category: 'Studio tabs',
    title: 'Import Long Video & Audio',
    summary: 'Bring in source footage, MP3 podcasts, or YouTube links to generate clips.',
    steps: [
      'Choose Upload file (MP4/MOV/WebM/MP3/WAV), YouTube link, or Paste transcript.',
      'If uploading an audio-only file, optionally attach a background image or video loop.',
      'Set your starting time and target reel duration, then click "Generate reels".',
    ],
  },
  studio_chapters: {
    id: 'studio_chapters',
    category: 'Audio & AI',
    title: 'AI Auto Chapters',
    summary: 'Automatically break a long video into thematic highlights with timestamps.',
    steps: [
      'Import a video with a transcript or paste a transcript in the importer.',
      'Pick a chapter density (Auto, 4, 6, 8, or 10) and click "Generate chapters".',
      'Click "Create reels from all chapters" to turn every chapter into a draft reel, or copy YouTube timestamps.',
    ],
  },
  studio_variations: {
    id: 'studio_variations',
    category: 'Audio & AI',
    title: 'Create Variations',
    summary: 'Spin multiple hook angles and pacing cuts from your current clip.',
    steps: [
      'Pick a variation angle (Max views, Contrarian hook, Story cut, or Fast listicle).',
      'Click generate to create alternate draft reels you can compare side by side.',
      'Select the best version and send it to the review queue or export it.',
    ],
  },
  studio_broll: {
    id: 'studio_broll',
    category: 'Audio & AI',
    title: 'Automated B-Roll Finder',
    summary: 'Finds relevant stock photos and footage from caption keywords and inserts cutaways automatically.',
    steps: [
      'Choose whether to search for a Mix of footage & photos, Photos only, or Videos only.',
      'Click "Find B-roll for highlights" to analyze your captions and pull matching media onto the timeline.',
      'Toggle any cutaway on/off, click Swap to try an alternate result, upload your own photo/video, or delete it.',
    ],
    tip: 'Enabled B-roll cutaways appear on the teal timeline track and animate right behind your captions during preview.',
  },
  tab_style: {
    id: 'tab_style',
    category: 'Studio tabs',
    title: 'Style & Brand Kits',
    summary: 'Customize caption look, animation, colors, watermark, and reusable Brand Kits.',
    steps: [
      'Apply a saved Brand Kit in one click to set font, colors, watermark, and outro CTA text.',
      'Pick a caption animation, preset, text/accent color, and placement.',
      'Enter a kit name and click "Save current style as kit" to reuse your look on future reels.',
    ],
  },
  tab_reframe: {
    id: 'tab_reframe',
    category: 'Studio tabs',
    title: 'Reframe & Aspect Ratio',
    summary: 'Fit horizontal footage cleanly into vertical 9:16, 4:5, 1:1, or 16:9 frames.',
    steps: [
      'Choose your target aspect ratio (9:16 for Reels/TikTok/Shorts, 16:9 for YouTube).',
      'Switch between Fit with blurred background or Fill frame (crop).',
      'Drag the video preview directly to move the focal point and use the scale slider to zoom.',
    ],
  },
  tab_captions: {
    id: 'tab_captions',
    category: 'Studio tabs',
    title: 'Captions & Highlight Words',
    summary: 'Edit timed subtitles, highlight emphasis words, and download SRT files.',
    steps: [
      'Click any caption line to edit text, timing, or its highlighted emphasis word.',
      'Toggle captions on/off for the current reel using the preview visibility toggle.',
      'Download a clean .srt subtitle file for uploading separately to YouTube or LinkedIn.',
    ],
    tip: 'Emphasis words automatically drive the synced SFX highlights in the Audio tab.',
  },
  tab_audio: {
    id: 'tab_audio',
    category: 'Studio tabs',
    title: 'Audio, Mixer, SFX & Dubbing',
    summary: 'Balance audio channels, sync custom or built-in SFX, master speech, and dub into other languages.',
    steps: [
      'Use the Audio mixer sliders (0%–150%) and mute toggles to balance Voice, Background music, SFX, and Original audio.',
      'Upload your own MP3/WAV/M4A sound effect or open the waveform preview player to audition risers, whooshes, and pops.',
      'Use Studio audio enhancement to clean up rumble and boost speech clarity, or scroll down to Dub video into another language.',
    ],
  },
  audio_enhancement: {
    id: 'audio_enhancement',
    category: 'Audio & AI',
    title: 'Studio Audio Enhancement',
    summary: 'Applies live high-pass filtering, vocal presence EQ, warmth, and compression to speech.',
    steps: [
      'Pick a preset (Studio voice, Podcast warm, Crisp broadcast, or Noisy room) to apply live during preview playback.',
      'Click Play to hear the EQ and compression on your uploaded video or dubbed voiceover.',
      'Click "Mastered WAV" to export the enhanced clip audio (trimmed to your reel start and duration).',
    ],
    tip: 'Works on both uploaded video/audio files and AI-dubbed voiceovers.',
  },
  audio_dubbing: {
    id: 'audio_dubbing',
    category: 'Audio & AI',
    title: 'Dub Video & Match Voice Style',
    summary: 'Translate captions and synthesize natural voiceover narration in 8 languages.',
    steps: [
      'Optional: click "Record", speak for 5–10 seconds in your normal pace/tone, then click "Stop" so AI matches your delivery style.',
      'Select your Target language, Voice persona, and optional Delivery style note.',
      'Click "Generate dubbed audio & captions", then press Play on the preview or download the dubbed WAV.',
    ],
    tip: 'Make sure your reel has at least one caption line before generating a dub.',
  },
  tab_schedule: {
    id: 'tab_schedule',
    category: 'Studio tabs',
    title: 'Publish & Schedule',
    summary: 'Set platforms, hook/description copy, posting date/time, and send for approval.',
    steps: [
      'Toggle target social platforms (Facebook, Mojo, Instagram, YouTube, TikTok, LinkedIn, Snapchat).',
      'Pick a scheduled date and time, refine your hook and description, or generate AI social copy.',
      'Click "Send for approval" to queue the reel for review before publishing.',
    ],
  },
  view_downloads: {
    id: 'view_downloads',
    category: 'Workspace',
    title: 'Downloaded Videos',
    summary: 'Manage source videos you imported or downloaded and send them straight back into Studio.',
    steps: [
      'Browse previously saved source clips or YouTube references stored locally.',
      'Click "Open in Studio" on any video to load it straight into the importer.',
      'Keep large files cleaned up here anytime to free browser storage.',
    ],
  },
  view_saved: {
    id: 'view_saved',
    category: 'Workspace',
    title: 'Saved Final Videos',
    summary: 'Preview, download, or organize finished rendered reels.',
    steps: [
      'Export finished reels from Studio to save them here for quick reuse.',
      'Click any card to preview playback, check duration/format, or download the file.',
      'Jump directly to Studio or Platforms to publish your saved reels.',
    ],
  },
  view_calendar: {
    id: 'view_calendar',
    category: 'Workspace',
    title: 'Content Calendar',
    summary: 'Plan and reschedule reels across the month in one visual grid.',
    steps: [
      'Click any scheduled reel to jump into Studio for edits or open its approval card.',
      'Check which days have drafts, pending reviews, approved reels, or published posts.',
      'Balance your weekly posting cadence across Facebook, Mojo, Instagram, YouTube, TikTok, LinkedIn, and Snapchat.',
    ],
  },
  view_approvals: {
    id: 'view_approvals',
    category: 'Workspace',
    title: 'Approvals & Review Queue',
    summary: 'Review draft reels, leave notes, and approve them for publishing.',
    steps: [
      'Inspect the reel hook, captions, scheduled date, and target platforms.',
      'Add a review note if changes are needed or return it to Studio.',
      'Click Approve (or Publish now) to lock the reel into your publishing schedule.',
    ],
  },
  view_analytics: {
    id: 'view_analytics',
    category: 'Workspace',
    title: 'Performance Analytics',
    summary: 'Track views, likes, comments, shares, and watch completion across clips.',
    steps: [
      'Compare top-performing reels to spot winning hooks and caption styles.',
      'Filter by platform to see where watch rate and engagement are highest.',
      'Click any clip to open it in Studio and create new variations of your winners.',
    ],
  },
  view_thumbnails: {
    id: 'view_thumbnails',
    category: 'Workspace',
    title: 'YouTube Thumbnail Studio',
    summary: 'Generate and customize high-contrast thumbnails for your long videos and shorts.',
    steps: [
      'Select a project or type a thumbnail headline and visual concept.',
      'Generate crisp cover options and fine-tune title text and layout.',
      'Download your finished thumbnail directly to upload with your video.',
    ],
  },
  view_platforms: {
    id: 'view_platforms',
    category: 'Workspace',
    title: 'Connected Platforms & Scheduler',
    summary: 'Connect Facebook, Mojo, Instagram, YouTube, TikTok, LinkedIn, and Snapchat with mandatory manual approval and upload scheduling.',
    steps: [
      'Open "How to connect apps" to copy your OAuth callback URL and see the required Settings > Secrets variables for each platform.',
      'Keep "Require manual approval before upload" enabled so every reel must be signed off in Approvals before upload.',
      'Use "Schedule reels for upload" below the cards to pick dates, times, and destination platforms, or click "Reset platforms" to restore clean defaults.',
    ],
  },
};

export const FEATURE_GUIDE_LIST: FeatureGuide[] = Object.values(FEATURE_GUIDES);

const DISMISSED_GUIDES_KEY = 'reel_creator_dismissed_guides_v1';

export function readDismissedGuides(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED_GUIDES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function setGuideDismissed(id: FeatureGuideId, dismissed: boolean): Set<string> {
  const next = readDismissedGuides();
  if (dismissed) next.add(id);
  else next.delete(id);
  try {
    window.localStorage.setItem(DISMISSED_GUIDES_KEY, JSON.stringify(Array.from(next)));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function resetAllDismissedGuides(): void {
  try {
    window.localStorage.removeItem(DISMISSED_GUIDES_KEY);
  } catch {
    // ignore storage errors
  }
}
