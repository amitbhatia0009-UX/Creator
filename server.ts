import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Shared Gemini client for text & structured JSON generation
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for audio transcription (gemini-3.5-transcribe)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const app = express();
app.use(express.json({ limit: '25mb' }));

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function getHttpStatus(error: unknown): number {
  const msg = getErrorMessage(error);
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('401') || msg.includes('API_KEY_INVALID')) return 401;
  if (msg.includes('400') || msg.includes('INVALID_ARGUMENT')) return 400;
  return 500;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'cadence-cut' });
});

// Transcribe uploaded audio (extracted from long video on the client or audio file)
app.post('/api/ai/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType, languageHint } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      languageHint?: string;
    };

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Missing audio data for transcription.' });
      return;
    }

    const safeMime =
      typeof mimeType === 'string' && mimeType.startsWith('audio/')
        ? mimeType
        : 'audio/webm';

    const prompt = languageHint
      ? `Transcribe this audio accurately in ${languageHint} with natural punctuation and clean sentence breaks.`
      : 'Transcribe this audio accurately with natural punctuation and clean sentence breaks.';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: safeMime,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      store: false,
    });

    const transcript = interaction.output_text?.trim() || '';
    if (!transcript) {
      res.status(502).json({ error: 'Transcription returned empty output. Please try a clearer audio track.' });
      return;
    }

    res.json({ transcript });
  } catch (error) {
    console.error('Transcription error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: `Audio transcription failed: ${getErrorMessage(error)}`,
    });
  }
});

// Generate short-form reels + timed automatic captions from long video transcript/topic
app.post('/api/ai/generate-reels', async (req, res) => {
  try {
    const { title, transcript, durationSec, targetCount, monthKey } = req.body as {
      title?: string;
      transcript?: string;
      durationSec?: number;
      targetCount?: number;
      monthKey?: string;
    };

    if (!transcript || typeof transcript !== 'string' || transcript.trim().length < 15) {
      res.status(400).json({
        error: 'Provide a transcript or video summary of at least 15 characters to generate reels.',
      });
      return;
    }

    const safeTitle = (typeof title === 'string' && title.trim() ? title.trim() : 'Untitled Long Video').slice(0, 140);
    const safeDuration = typeof durationSec === 'number' && durationSec >= 30 ? Math.min(durationSec, 14400) : 600;
    const count = typeof targetCount === 'number' ? Math.max(1, Math.min(20, Math.round(targetCount))) : 4;
    const activeMonth = typeof monthKey === 'string' && /^\d{4}-\d{2}$/.test(monthKey)
      ? monthKey
      : new Date().toISOString().slice(0, 7);
    const captionLineTarget = count > 8 ? '4 to 6' : count > 5 ? '5 to 7' : '6 to 8';

    const systemInstruction = `You are a senior short-form viral video editor and retention strategist (OpusClip-caliber).
Analyze the long-form video title, duration, and transcript carefully to identify the ${count} STRONGEST moments most likely to earn high views, completion rate, shares, and likes (scroll-stopping opening hooks, contrarian takes, emotional highs, concrete frameworks, surprising stats, or crisp story arcs).
Rank them from strongest engagement potential to next strongest.
For each reel (each 24 to 55 seconds long), produce:
- A crisp, high-retention editorial title (max 65 chars)
- A punchy scroll-stopping opening hook line (max 110 chars)
- A concise social post description with 3-4 relevant hashtags (max 280 chars)
- engagementReason: 1 short sentence (max 110 chars) explaining why this specific moment earns more views and likes
- startSec and endSec within the source video duration (${safeDuration} seconds), with endSec - startSec between 24 and 55
- ${captionLineTarget} sequential timed caption segments spanning from 0 to (endSec - startSec), each concise (4 to 8 words) for rapid vertical reel reading, plus one emphasisWord from that line
- recommendedPlatforms chosen from ["instagram", "youtube", "tiktok", "linkedin"]
- suggestedDay (integer 1 to 28) spread cleanly across ${activeMonth}
- suggestedTime in HH:MM 24-hour format (e.g. "09:30", "12:15", "18:00")
Avoid clickbait spam, fake hype, or emojis.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `Video Title: ${safeTitle}\nSource Duration: ${safeDuration} seconds\nTarget Month: ${activeMonth}\n\nTranscript / Source Notes:\n${transcript.slice(0, 12000)}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reels: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  hook: { type: 'string' },
                  description: { type: 'string' },
                  engagementReason: { type: 'string' },
                  startSec: { type: 'number' },
                  endSec: { type: 'number' },
                  recommendedPlatforms: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  suggestedDay: { type: 'integer' },
                  suggestedTime: { type: 'string' },
                  captions: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        startSec: { type: 'number' },
                        endSec: { type: 'number' },
                        text: { type: 'string' },
                        emphasisWord: { type: 'string' },
                      },
                      required: ['startSec', 'endSec', 'text', 'emphasisWord'],
                    },
                  },
                },
                required: [
                  'title',
                  'hook',
                  'description',
                  'engagementReason',
                  'startSec',
                  'endSec',
                  'recommendedPlatforms',
                  'suggestedDay',
                  'suggestedTime',
                  'captions',
                ],
              },
            },
          },
          required: ['reels'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'AI reel extraction returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText) as { reels?: unknown[] };
    res.json({ reels: Array.isArray(parsed.reels) ? parsed.reels : [] });
  } catch (error) {
    console.error('Generate reels error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: `Could not generate reels: ${getErrorMessage(error)}`,
    });
  }
});

// Create distinct A/B variations by analyzing either a selected reel or an uploaded video transcript
app.post('/api/ai/reel-variations', async (req, res) => {
  try {
    const { sourceMode, reel, video, variationCount, angleFocus, monthKey } = req.body as {
      sourceMode?: 'reel' | 'video';
      reel?: {
        title?: string;
        hook?: string;
        description?: string;
        durationSec?: number;
        captions?: Array<{ startSec: number; endSec: number; text: string; emphasisWord?: string }>;
      };
      video?: {
        title?: string;
        transcript?: string;
        durationSec?: number;
      };
      variationCount?: number;
      angleFocus?: string;
      monthKey?: string;
    };

    const count =
      typeof variationCount === 'number'
        ? Math.max(1, Math.min(12, Math.round(variationCount)))
        : 3;
    const focus = (typeof angleFocus === 'string' && angleFocus.trim()
      ? angleFocus.trim()
      : 'Maximize views, watch retention, and likes with distinct opening hooks and pacing'
    ).slice(0, 300);
    const activeMonth =
      typeof monthKey === 'string' && /^\d{4}-\d{2}$/.test(monthKey)
        ? monthKey
        : new Date().toISOString().slice(0, 7);

    const useVideo = sourceMode === 'video' && video?.transcript && video.transcript.trim().length >= 15;
    if (!useVideo && (!reel || !Array.isArray(reel.captions) || reel.captions.length === 0)) {
      res.status(400).json({
        error: 'Provide a selected reel or an uploaded video transcript to generate variations.',
      });
      return;
    }

    const baseDuration = useVideo
      ? Math.max(20, Math.min(Number(video?.durationSec || 600), 14400))
      : Math.max(12, Math.min(Number(reel?.durationSec || 35), 180));

    const systemInstruction = `You are a creative director specializing in high-performing short-form A/B reel variations.
Analyze the provided ${useVideo ? 'long-form video transcript' : 'selected reel'} and create ${count} genuinely distinct variations optimized to earn more views, saves, and likes.
Creative goal: ${focus}
Each variation MUST try a meaningfully different hook angle, caption rhythm, or platform framing (e.g., contrarian opening, fast listicle cut, founder insight, storytelling arc, question-led hook).
Constraints:
- Title: concise and distinct (max 65 chars).
- angleLabel: short 2-3 word label (e.g., "Contrarian Hook", "Fast Takeaway", "Story Cut").
- engagementReason: 1 crisp sentence explaining why this angle earns stronger retention/likes.
- hook: scroll-stopping first line (max 110 chars).
- description: social post caption with 3 hashtags (max 280 chars).
- startSec and endSec within source duration (${baseDuration}s), clip length 20 to 55 seconds (for a single reel, keep close to its duration).
- 5 to 7 sequential timed captions spanning 0 to clip duration, concise (4-8 words each) with one emphasisWord.
- recommendedPlatforms from ["instagram", "youtube", "tiktok", "linkedin"].
- recommendedAnimation from ["pop", "slide_up", "bounce", "karaoke", "typewriter", "fade"].
- recommendedPreset from ["clean_box", "bold_outline", "highlight_active", "minimal_shadow"].
- recommendedPlacement from ["top", "center", "bottom"].
- recommendedAspectRatio from ["9:16", "4:5", "1:1", "16:9"].
- suggestedDay (1 to 28) spread across ${activeMonth}, suggestedTime (HH:MM 24h).
Avoid clickbait spam or emojis.`;

    const inputPayload = useVideo
      ? `Source Video Title: ${(video?.title || 'Uploaded Video').slice(0, 140)}\nDuration: ${baseDuration}s\nTranscript:\n${video!.transcript!.slice(0, 12000)}`
      : JSON.stringify({
          sourceReel: {
            title: reel?.title,
            hook: reel?.hook,
            description: reel?.description,
            durationSec: baseDuration,
            captions: reel?.captions?.slice(0, 30),
          },
        });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: inputPayload,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            variations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  angleLabel: { type: 'string' },
                  engagementReason: { type: 'string' },
                  hook: { type: 'string' },
                  description: { type: 'string' },
                  startSec: { type: 'number' },
                  endSec: { type: 'number' },
                  recommendedPlatforms: { type: 'array', items: { type: 'string' } },
                  recommendedAnimation: { type: 'string' },
                  recommendedPreset: { type: 'string' },
                  recommendedPlacement: { type: 'string' },
                  recommendedAspectRatio: { type: 'string' },
                  suggestedDay: { type: 'integer' },
                  suggestedTime: { type: 'string' },
                  captions: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        startSec: { type: 'number' },
                        endSec: { type: 'number' },
                        text: { type: 'string' },
                        emphasisWord: { type: 'string' },
                      },
                      required: ['startSec', 'endSec', 'text', 'emphasisWord'],
                    },
                  },
                },
                required: [
                  'title',
                  'angleLabel',
                  'engagementReason',
                  'hook',
                  'description',
                  'startSec',
                  'endSec',
                  'recommendedPlatforms',
                  'recommendedAnimation',
                  'recommendedPreset',
                  'recommendedPlacement',
                  'recommendedAspectRatio',
                  'suggestedDay',
                  'suggestedTime',
                  'captions',
                ],
              },
            },
          },
          required: ['variations'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Variation generator returned empty output.' });
      return;
    }

    const parsed = JSON.parse(rawText) as { variations?: unknown[] };
    res.json({ variations: Array.isArray(parsed.variations) ? parsed.variations : [] });
  } catch (error) {
    console.error('Reel variations error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: `Could not create variations: ${getErrorMessage(error)}`,
    });
  }
});

// Optimize monthly calendar schedule for unscheduled / pending reels
app.post('/api/ai/plan-month', async (req, res) => {
  try {
    const { monthKey, reels } = req.body as {
      monthKey?: string;
      reels?: Array<{ id: string; title: string; platforms: string[]; status: string }>;
    };

    if (!Array.isArray(reels) || reels.length === 0) {
      res.status(400).json({ error: 'No reels available to plan for this month.' });
      return;
    }

    const activeMonth = typeof monthKey === 'string' && /^\d{4}-\d{2}$/.test(monthKey)
      ? monthKey
      : new Date().toISOString().slice(0, 7);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are a social media content scheduler. Distribute the provided reels across optimal publishing dates in ${activeMonth} (YYYY-MM-DD) and peak engagement times (HH:MM 24h format). Avoid scheduling two reels on the same day unless necessary. Space posts evenly (2-4 days apart).`,
      input: JSON.stringify(reels.slice(0, 20)),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            schedule: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  scheduledDate: { type: 'string' },
                  scheduledTime: { type: 'string' },
                },
                required: ['id', 'scheduledDate', 'scheduledTime'],
              },
            },
          },
          required: ['schedule'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Schedule planner returned empty output.' });
      return;
    }

    const parsed = JSON.parse(rawText) as { schedule?: unknown[] };
    res.json({ schedule: Array.isArray(parsed.schedule) ? parsed.schedule : [] });
  } catch (error) {
    console.error('Plan month error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: `Failed to optimize monthly calendar: ${getErrorMessage(error)}`,
    });
  }
});

// AI Video Editor: apply plain-English edits or one-click auto-polish with zero coding
app.post('/api/ai/edit-reel', async (req, res) => {
  try {
    const { instruction, reel } = req.body as {
      instruction?: string;
      reel?: {
        title?: string;
        hook?: string;
        description?: string;
        durationSec?: number;
        captions?: Array<{ startSec: number; endSec: number; text: string; emphasisWord?: string }>;
        captionStyle?: Record<string, unknown>;
      };
    };

    if (!reel || !Array.isArray(reel.captions)) {
      res.status(400).json({ error: 'Missing reel data for AI editing.' });
      return;
    }

    const userPrompt =
      typeof instruction === 'string' && instruction.trim()
        ? instruction.trim().slice(0, 600)
        : 'Auto-polish this reel: remove filler words, sharpen the hook and caption punchiness, set an energetic creator animation, and refine the social description.';

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are an expert short-form video editor (OpusClip-caliber). Edit the provided reel strictly according to the creator's instruction.
Return updated fields and a concise 1-sentence editSummary describing what changed.
Constraints:
- Preserve chronological startSec/endSec within the reel duration (${Math.max(10, Number(reel.durationSec || 35))}s).
- Keep caption lines short and punchy (4-9 words each, max 40 lines).
- Valid animation values: ["none", "pop", "slide_up", "bounce", "typewriter", "karaoke", "fade"].
- Valid preset values: ["clean_box", "bold_outline", "highlight_active", "minimal_shadow"].
- Valid placement values: ["top", "center", "bottom"].
- Valid audioPreset values: ["off", "studio_voice", "podcast_warm", "crisp_broadcast", "noisy_room"].
- No emojis or clickbait hype.`,
      input: JSON.stringify({
        instruction: userPrompt,
        currentReel: reel,
      }),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            editSummary: { type: 'string' },
            title: { type: 'string' },
            hook: { type: 'string' },
            description: { type: 'string' },
            captions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  startSec: { type: 'number' },
                  endSec: { type: 'number' },
                  text: { type: 'string' },
                  emphasisWord: { type: 'string' },
                },
                required: ['startSec', 'endSec', 'text', 'emphasisWord'],
              },
            },
            recommendedAnimation: { type: 'string' },
            recommendedPreset: { type: 'string' },
            recommendedPlacement: { type: 'string' },
            recommendedAudioPreset: { type: 'string' },
          },
          required: [
            'editSummary',
            'title',
            'hook',
            'description',
            'captions',
            'recommendedAnimation',
            'recommendedPreset',
            'recommendedPlacement',
            'recommendedAudioPreset',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'AI editor returned an empty response.' });
      return;
    }

    res.json(JSON.parse(rawText));
  } catch (error) {
    console.error('AI edit error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: `AI edit failed: ${getErrorMessage(error)}`,
    });
  }
});

// Voice Dubbing: translate timed captions + synthesize natural WAV voiceover via gemini-3.8-flash-lite-tts
app.post('/api/ai/dub-reel', async (req, res) => {
  try {
    const { captions, targetLanguage, languageCode, voice, speakingStyle } = req.body as {
      captions?: Array<{ startSec: number; endSec: number; text: string; emphasisWord?: string }>;
      targetLanguage?: string;
      languageCode?: string;
      voice?: string;
      speakingStyle?: string;
    };

    if (!Array.isArray(captions) || captions.length === 0) {
      res.status(400).json({ error: 'No captions available to dub.' });
      return;
    }

    const safeLang = (typeof targetLanguage === 'string' && targetLanguage.trim()
      ? targetLanguage.trim()
      : 'English (US)'
    ).slice(0, 40);
    const safeCode =
      typeof languageCode === 'string' && /^[a-z]{2}-[A-Z]{2}$/.test(languageCode)
        ? languageCode
        : 'en-US';
    const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
    const safeVoice = allowedVoices.includes(voice || '') ? String(voice) : 'Kore';
    const safeStyle = (typeof speakingStyle === 'string' && speakingStyle.trim()
      ? speakingStyle.trim()
      : 'Natural, confident creator narration'
    ).slice(0, 120);

    // Step 1: Translate / adapt captions naturally to match timing
    const translation = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `Translate and naturally adapt these timed short-form video captions into ${safeLang}. Keep each line concise so spoken duration matches the original startSec/endSec timing. Pick one strong emphasisWord from each translated line.`,
      input: JSON.stringify(captions.slice(0, 40)),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            captions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  startSec: { type: 'number' },
                  endSec: { type: 'number' },
                  text: { type: 'string' },
                  emphasisWord: { type: 'string' },
                },
                required: ['startSec', 'endSec', 'text', 'emphasisWord'],
              },
            },
          },
          required: ['captions'],
        },
      },
    });

    const parsed = JSON.parse(translation.output_text?.trim() || '{"captions":[]}') as {
      captions?: Array<{ startSec: number; endSec: number; text: string; emphasisWord: string }>;
    };
    const dubbedCaptions =
      Array.isArray(parsed.captions) && parsed.captions.length > 0 ? parsed.captions : captions;

    const fullScript = dubbedCaptions.map((c) => c.text).join(' ').slice(0, 2200);

    // Step 2: Synthesize crisp WAV voiceover using gemini-3.8-flash-lite-tts on v1beta
    const tts = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: fullScript,
          annotations: [
            {
              type: 'speech_metadata',
              style: safeStyle,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: safeCode,
            voice: safeVoice,
          },
        ],
      },
      store: false,
    });

    const audio = tts.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Voice dubbing returned no audio data.' });
      return;
    }

    res.json({
      dubbedCaptions,
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      language: safeLang,
      voice: safeVoice,
    });
  } catch (error) {
    console.error('Voice dubbing error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: `Voice dubbing failed: ${getErrorMessage(error)}`,
    });
  }
});

// YouTube Thumbnail Creative Direction: high-CTR headline, sub-tag, layout & palette
app.post('/api/ai/thumbnail-copy', async (req, res) => {
  try {
    const { title, hook, description } = req.body as {
      title?: string;
      hook?: string;
      description?: string;
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are a YouTube packaging strategist. Create 3 distinct high-CTR thumbnail text concepts for a video. Each headline must be 2 to 4 punchy words (no clickbait spam, no emojis), paired with a short 2-3 word kicker badge, a recommended template id from ["split_impact", "editorial_dark", "bold_center", "spotlight_left"], and a high-contrast hex accent color.`,
      input: `Title: ${(title || '').slice(0, 140)}\nHook: ${(hook || '').slice(0, 240)}\nSummary: ${(description || '').slice(0, 600)}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            concepts: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  headline: { type: 'string' },
                  kicker: { type: 'string' },
                  template: { type: 'string' },
                  accentColor: { type: 'string' },
                },
                required: ['headline', 'kicker', 'template', 'accentColor'],
              },
            },
          },
          required: ['concepts'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"concepts":[]}');
    res.json(parsed);
  } catch (error) {
    console.error('Thumbnail copy error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: `Could not suggest thumbnail concepts: ${getErrorMessage(error)}`,
    });
  }
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence Cut server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
