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
  | 'studio_timeline'
  | 'studio_resize'
  | 'studio_shortcuts'
  | 'studio_chapters'
  | 'studio_variations'
  | 'studio_broll'
  | 'audio_enhancement'
  | 'audio_dubbing';

export interface FeatureGuide {
  id: FeatureGuideId;
  category: 'Workspace' | 'Studio tabs' | 'Timeline & Resize' | 'Audio & AI';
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
    summary: 'Turn long videos, audio files, or YouTube links into polished reels with a multi-track timeline.',
    steps: [
      'Open "Import & Downloaded video" from the sidebar to upload a video/MP3 or fetch a YouTube link, then click "Open in studio".',
      'Use the left tool rail (Clips, Edit, Resize, Media) to switch clips, pick a custom background color, resize for any social platform, or upload media.',
      'Click and drag captions directly on the preview screen to position them, and edit video, audio, captions, and SFX on the multi-track timeline below.',
      'Press the keyboard shortcut icon (or ?) for play/pause, trimming, undo/redo, and timeline hotkeys.',
    ],
    tip: 'Click the Help icon anytime to open feature instructions—help stays minimized until you need it.',
  },
  studio_importer: {
    id: 'studio_importer',
    category: 'Studio tabs',
    title: 'Import Video & Reel Settings (Popup)',
    summary: 'Review your selected video from Import & Downloaded video and configure how reels are generated.',
    steps: [
      'Choose a video in "Import & Downloaded video" and click "Open in studio" to open this popup.',
      'Adjust your reel count, target duration, and start time, and review or edit the source title and transcript.',
      'Click "Generate reels" in the footer bar to create your reel clips in Studio.',
    ],
    tip: 'Drag the header bar to move the popup anywhere on screen, or press Escape to close.',
  },
  studio_timeline: {
    id: 'studio_timeline',
    category: 'Timeline & Resize',
    title: 'Multi-Track Timeline (Float & Inline Edit)',
    summary: 'Edit video scenes, B-roll, captions, separate audio files, and SFX on a draggable timeline.',
    steps: [
      'Drop MP4/MOV/PNG/JPG/MP3/WAV files directly onto the timeline or click "+ Add media" to add video clips, blank color scenes, or audio tracks.',
      'Drag clip edges to trim, move the playhead and click "Split" to cut a clip in two, or click a clip to adjust speed, volume, mute, opacity, duplicate, reorder, or delete.',
      'Click any block on the C1 Text track to open the inline multiline caption editor (text, highlight word, start/end timing, add/delete).',
      'Click any SFX pin on A2 SFX to swap between all built-in and uploaded sounds via dropdown, nudge timing, mute, or delete—or toggle "SFX On / Off" to mute all SFX at once.',
      'Drag the top handle bar up or down to resize the timeline height, or click "Float" to detach and drag the timeline anywhere on screen.',
    ],
    tip: 'Use Zoom (- / +), S/M/L height presets, CC caption toggle, and Hide to customize your workspace.',
  },
  studio_resize: {
    id: 'studio_resize',
    category: 'Timeline & Resize',
    title: '7-Platform Resize, 16:9 Text & Background',
    summary: 'Resize for Facebook, Instagram, YouTube, TikTok, Mojo, LinkedIn, and Snapchat with full widescreen text control.',
    steps: [
      'Open the Resize tool on the left rail and pick any of the 7 social platform cards to view all formats and sizes (9:16, 4:5, 1:1, 16:9, and 2:3 including Reels, Stories, Posts, Carousels, Shorts, and Spotlight).',
      'Or enter custom Width, Height, and Unit (px/in/cm) with aspect-ratio lock and click "Apply size".',
      'In 16:9 (and any ratio), use Text layout & position to snap text to Screen Left, Center, or Right, adjust Horizontal/Vertical/Box Width sliders, choose text alignment, and type multiline text.',
      'Click and drag caption text directly on the preview canvas to position it visually, or use arrow keys when selected.',
      'Open the Edit tool on the left rail to pick a preset or custom hex background color behind your video.',
    ],
  },
  studio_shortcuts: {
    id: 'studio_shortcuts',
    category: 'Timeline & Resize',
    title: 'Keyboard Shortcuts Guide',
    summary: 'Work faster with hotkeys for playback, trimming, and undo/redo history.',
    steps: [
      'Click the Keyboard icon in the Studio header to open the shortcuts guide modal.',
      'Use hotkeys to toggle play/pause, nudge or trim timeline clips, and undo/redo edits.',
      'Click Undo or Redo directly inside the shortcuts modal if you want to step backward or forward.',
    ],
  },
  studio_chapters: {
    id: 'studio_chapters',
    category: 'Audio & AI',
    title: 'AI Auto Chapters',
    summary: 'Automatically break a long video into thematic highlights with timestamps.',
    steps: [
      'Import a video with a transcript or paste a transcript in the importer popup.',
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
    title: 'Automated B-Roll, Vector & Stock Finder',
    summary: 'Searches free stock photos, vectors, and videos based on caption keywords.',
    steps: [
      'Choose a media mode (Mix, Photos, Vectors, or Videos) and click "Find B-roll".',
      'Browse matching free stock images, vectors, and videos and insert the ones you want onto the V2 B-roll track.',
      'Toggle any cutaway on/off, swap results, upload your own photo/video, or delete it from the timeline.',
    ],
    tip: 'Enabled B-roll and vector cutaways appear on the V2 track and play smoothly behind your captions.',
  },
  tab_style: {
    id: 'tab_style',
    category: 'Studio tabs',
    title: 'Style, Fonts, Animations & Brand Kits',
    summary: 'Customize caption font style, animation dropdowns, colors, watermark, and reusable Brand Kits.',
    steps: [
      'Choose your font style and caption animation directly from the dropdown menus.',
      'Adjust caption preset, text/accent color, placement, alignment, and watermark handle.',
      'Apply a saved Brand Kit in one click, or save your current look as a reusable kit for future reels.',
    ],
  },
  tab_reframe: {
    id: 'tab_reframe',
    category: 'Studio tabs',
    title: 'Reframe, Timing & Brand Templates',
    summary: 'Adjust clip start time, duration, fit mode, focal crop, and reusable brand templates.',
    steps: [
      'Set the starting time and duration for the active reel using the mm:ss input or quick +/-5s buttons.',
      'Switch between Fit with blurred background or Fill frame (crop) and drag the video preview to adjust the focal point.',
      'Use the Resize tool on the left rail to change platform aspect ratios and 16:9 text layout.',
    ],
  },
  tab_captions: {
    id: 'tab_captions',
    category: 'Studio tabs',
    title: 'Multiline Captions & Highlight Words',
    summary: 'Write multiline subtitles, highlight emphasis words, and download SRT files.',
    steps: [
      'Edit captions right in the Captions tab OR click any block on the C1 Text timeline track.',
      'Press Enter inside any caption text box to create clean multiline subtitles.',
      'Drag text directly on the preview screen to place it on the left, center, right, top, or bottom.',
      'Download a clean .srt subtitle file anytime.',
    ],
    tip: 'Emphasis words automatically drive the synced SFX highlights on the A2 SFX track.',
  },
  tab_audio: {
    id: 'tab_audio',
    category: 'Studio tabs',
    title: 'Audio, Mixer, All SFX & Dubbing',
    summary: 'Balance audio channels, manage separate A1 audio tracks, swap SFX from a full dropdown, and dub into 8 languages.',
    steps: [
      'Use the Audio mixer sliders (0%–150%) and mute toggles to balance Voice, Music, SFX, and Original audio.',
      'Use "SFX On / Off" to enable or disable all audio SFX sounds at once, or click any SFX pin on the timeline to pick a replacement from the grouped dropdown of all sounds.',
      'Add separate MP3/WAV/M4A music or voice tracks directly onto the A1 Audio timeline lane.',
      'Use Studio audio enhancement to polish speech or Dub video into another language.',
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
      'Click "Send for approval" to queue the reel for mandatory review before uploading.',
    ],
  },
  view_downloads: {
    id: 'view_downloads',
    category: 'Workspace',
    title: 'Import & Downloaded video',
    summary: 'Import YouTube links or upload local videos, then send any video straight into Studio.',
    steps: [
      'Paste a YouTube link or upload an MP4/MOV/WebM file from your PC to save it here.',
      'Click "Open in studio" on any video to open it inside Studio\'s reel creation popup.',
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
    title: 'AI Auto Thumbnail Studio',
    summary: 'Auto-pick the most engaging frame from the timeline and generate thumbnails for all 7 social platforms.',
    steps: [
      'Select a reel and let the auto thumbnail generator pick the most engaging frame.',
      'Switch between YouTube, Facebook, Instagram, Mojo, TikTok, Snapchat, and LinkedIn sizes.',
      'Download your finished thumbnail in PNG, JPEG, GIF, WebP, or EPS format.',
    ],
  },
  view_platforms: {
    id: 'view_platforms',
    category: 'Workspace',
    title: 'Connected Platforms & Credentials',
    summary: 'Connect Facebook, Mojo, Instagram, YouTube, TikTok, LinkedIn, and Snapchat with guided credential setup, manual approval, and scheduling.',
    steps: [
      'Click "Configure keys" on any platform card to enter its Client ID, Client Secret, Token URL, Authorization URL, and Scopes, and copy your OAuth Redirect URI or .env snippet.',
      'Keep "Require manual approval before upload" enabled so every reel must be approved in Approvals before upload.',
      'Use "Schedule reels for upload" below the cards to pick dates, times, and destination platforms, or click "Reset platforms" to restore defaults.',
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
