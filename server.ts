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

function isRateLimitError(error: unknown): boolean {
  const msg = getErrorMessage(error);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('rate limit');
}

function getHttpStatus(error: unknown): number {
  const msg = getErrorMessage(error);
  if (isRateLimitError(error)) return 429;
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('401') || msg.includes('API_KEY_INVALID')) return 401;
  if (msg.includes('400') || msg.includes('INVALID_ARGUMENT')) return 400;
  return 500;
}

function formatClientError(prefix: string, error: unknown): string {
  const msg = getErrorMessage(error);
  if (isRateLimitError(error)) {
    return `${prefix}: Free Tier daily quota reached across available Gemini models. Please retry later or select a billing-enabled API key in Settings > Secrets.`;
  }
  return `${prefix}: ${msg}`;
}

// Rotate across free-tier text models when a model's daily request quota returns 429
const FREE_TIER_TEXT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-helium',
] as const;

type TextInteractionParams = Omit<Parameters<typeof ai.interactions.create>[0], 'model' | 'stream'>;

async function createTextInteraction(
  params: TextInteractionParams
): Promise<{ output_text?: string }> {
  let lastError: unknown;
  for (const model of FREE_TIER_TEXT_MODELS) {
    try {
      const result = await ai.interactions.create({
        ...params,
        model,
        store: false,
        stream: false,
      } as Parameters<typeof ai.interactions.create>[0]);
      return result as { output_text?: string };
    } catch (error) {
      lastError = error;
      if (isRateLimitError(error)) {
        console.warn(`Model ${model} hit 429 rate limit; trying next free-tier model...`);
        continue;
      }
      throw error;
    }
  }
  throw lastError;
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

    const interaction = await createTextInteraction({
      system_instruction: systemInstruction,
      input: `Video Title: ${safeTitle}\nSource Duration: ${safeDuration} seconds\nTarget Month: ${activeMonth}\n\nTranscript / Source Notes:\n${transcript.slice(0, 12000)}`,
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
      error: formatClientError('Could not generate reels', error),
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

    const interaction = await createTextInteraction({
      system_instruction: systemInstruction,
      input: inputPayload,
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
      error: formatClientError('Could not create variations', error),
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

    const interaction = await createTextInteraction({
      system_instruction: `You are a social media content scheduler. Distribute the provided reels across optimal publishing dates in ${activeMonth} (YYYY-MM-DD) and peak engagement times (HH:MM 24h format). Avoid scheduling two reels on the same day unless necessary. Space posts evenly (2-4 days apart).`,
      input: JSON.stringify(reels.slice(0, 20)),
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
      error: formatClientError('Failed to optimize monthly calendar', error),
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

    const interaction = await createTextInteraction({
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
      error: formatClientError('AI edit failed', error),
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
    const translation = await createTextInteraction({
      system_instruction: `Translate and naturally adapt these timed short-form video captions into ${safeLang}. Keep each line concise so spoken duration matches the original startSec/endSec timing. Pick one strong emphasisWord from each translated line.`,
      input: JSON.stringify(captions.slice(0, 40)),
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
      error: formatClientError('Voice dubbing failed', error),
    });
  }
});

// Fast single-step voiceover narration for reel preview & export (gemini-3.8-flash-lite-tts)
app.post('/api/ai/narrate-reel', async (req, res) => {
  try {
    const { text, voice, languageCode, speakingStyle } = req.body as {
      text?: string;
      voice?: string;
      languageCode?: string;
      speakingStyle?: string;
    };

    const script = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 2200) : '';
    if (script.length < 3) {
      res.status(400).json({ error: 'No caption script available to narrate.' });
      return;
    }

    const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
    const safeVoice = allowedVoices.includes(voice || '') ? String(voice) : 'Kore';
    const safeCode =
      typeof languageCode === 'string' && /^[a-z]{2}-[A-Z]{2}$/.test(languageCode)
        ? languageCode
        : 'en-US';
    const safeStyle = (typeof speakingStyle === 'string' && speakingStyle.trim()
      ? speakingStyle.trim()
      : 'Clear, natural, engaging short-form creator voiceover'
    ).slice(0, 120);

    const tts = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: script,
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
      res.status(502).json({ error: 'Voice narration returned no audio data.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      voice: safeVoice,
    });
  } catch (error) {
    console.error('Voice narration error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('Voice narration failed', error),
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

    const interaction = await createTextInteraction({
      system_instruction: `You are a YouTube packaging strategist. Create 3 distinct high-CTR thumbnail text concepts for a video. Each headline must be 2 to 4 punchy words (no clickbait spam, no emojis), paired with a short 2-3 word kicker badge, a recommended template id from ["split_impact", "editorial_dark", "bold_center", "spotlight_left"], and a high-contrast hex accent color.`,
      input: `Title: ${(title || '').slice(0, 140)}\nHook: ${(hook || '').slice(0, 240)}\nSummary: ${(description || '').slice(0, 600)}`,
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
      error: formatClientError('Could not suggest thumbnail concepts', error),
    });
  }
});

// YouTube URL Import: strict allowlist validation + oEmbed metadata + public caption track extraction
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let candidate = '';
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
  } else if (parsed.pathname === '/watch') {
    candidate = parsed.searchParams.get('v') || '';
  } else {
    const match = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
    if (match) candidate = match[1];
  }

  return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function parseJsonObjectAfterMarker(source: string, marker: string): Record<string, unknown> | null {
  const idx = source.indexOf(marker);
  if (idx === -1) return null;
  const start = source.indexOf('{', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1)) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 9000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

app.post('/api/youtube/import', async (req, res) => {
  try {
    const { url } = req.body as { url?: string };
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'Please enter a YouTube video URL.' });
      return;
    }

    const videoId = extractYouTubeVideoId(url);
    if (!videoId) {
      res.status(400).json({
        error: 'Enter a valid YouTube link (youtube.com/watch?v=..., youtu.be/..., or /shorts/...).',
      });
      return;
    }

    const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const defaultThumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    let title = '';
    let author = '';
    let thumbnailUrl = defaultThumb;
    let durationSec = 600;
    let description = '';
    let transcript = '';
    let transcriptSource: 'captions' | 'description' | 'url_context' | 'none' = 'none';
    let captionLanguage = '';
    let warning = '';

    // 1. Official public oEmbed metadata (title, channel, thumbnail)
    try {
      const oembedRes = await fetchWithTimeout(oembedUrl, {
        headers: { 'User-Agent': 'CadenceCut/1.0' },
      });
      if (oembedRes.ok) {
        const meta = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (typeof meta.title === 'string') title = meta.title.trim().slice(0, 140);
        if (typeof meta.author_name === 'string') author = meta.author_name.trim().slice(0, 80);
        if (typeof meta.thumbnail_url === 'string' && meta.thumbnail_url.startsWith('https://i.ytimg.com/')) {
          thumbnailUrl = meta.thumbnail_url;
        }
      } else if (oembedRes.status === 404 || oembedRes.status === 401) {
        res.status(404).json({
          error: 'That YouTube video could not be accessed. Make sure it is public and the link is correct.',
        });
        return;
      }
    } catch {
      // Continue to watch page / fallback
    }

    // 2. Watch page player response (duration, description, public caption tracks)
    try {
      const pageRes = await fetchWithTimeout(`${canonicalUrl}&hl=en`, {
        headers: {
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        const player =
          parseJsonObjectAfterMarker(html, 'var ytInitialPlayerResponse =') ||
          parseJsonObjectAfterMarker(html, 'ytInitialPlayerResponse =');

        if (player) {
          const videoDetails = player.videoDetails as Record<string, unknown> | undefined;
          if (videoDetails) {
            if (!title && typeof videoDetails.title === 'string') {
              title = videoDetails.title.trim().slice(0, 140);
            }
            if (!author && typeof videoDetails.author === 'string') {
              author = videoDetails.author.trim().slice(0, 80);
            }
            if (typeof videoDetails.shortDescription === 'string') {
              description = videoDetails.shortDescription.trim().slice(0, 4000);
            }
            const parsedLen = Number(videoDetails.lengthSeconds);
            if (Number.isFinite(parsedLen) && parsedLen > 0) {
              durationSec = Math.min(14400, Math.max(30, Math.round(parsedLen)));
            }
          }

          const captionsObj = player.captions as Record<string, unknown> | undefined;
          const renderer = captionsObj?.playerCaptionsTracklistRenderer as
            | { captionTracks?: Array<{ baseUrl?: string; languageCode?: string; kind?: string; name?: { simpleText?: string } }> }
            | undefined;
          const tracks = Array.isArray(renderer?.captionTracks) ? renderer!.captionTracks : [];

          if (tracks.length > 0) {
            const preferredTrack =
              tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr') ||
              tracks.find((t) => t.languageCode?.startsWith('en')) ||
              tracks[0];

            if (preferredTrack?.baseUrl) {
              let trackUrl: URL | null = null;
              try {
                trackUrl = new URL(preferredTrack.baseUrl);
              } catch {
                trackUrl = null;
              }

              // Strictly allowlist official YouTube timedtext endpoint
              if (
                trackUrl &&
                trackUrl.protocol === 'https:' &&
                (trackUrl.hostname === 'www.youtube.com' || trackUrl.hostname === 'youtube.com') &&
                trackUrl.pathname === '/api/timedtext'
              ) {
                trackUrl.searchParams.set('fmt', 'json3');
                const capRes = await fetchWithTimeout(trackUrl.toString(), {
                  headers: { 'Accept-Language': 'en-US,en;q=0.9' },
                });
                if (capRes.ok) {
                  const rawCap = await capRes.text();
                  let extractedLines: string[] = [];

                  if (rawCap.trim().startsWith('{')) {
                    try {
                      const jsonCap = JSON.parse(rawCap) as {
                        events?: Array<{ segs?: Array<{ utf8?: string }> }>;
                      };
                      extractedLines = (jsonCap.events || [])
                        .map((ev) => (ev.segs || []).map((s) => s.utf8 || '').join(''))
                        .map((s) => s.replace(/\s+/g, ' ').trim())
                        .filter(Boolean);
                    } catch {
                      extractedLines = [];
                    }
                  } else {
                    const textMatches = rawCap.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g);
                    for (const match of textMatches) {
                      const cleaned = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ''))
                        .replace(/\s+/g, ' ')
                        .trim();
                      if (cleaned) extractedLines.push(cleaned);
                    }
                  }

                  const joined = extractedLines.join(' ').replace(/\s+/g, ' ').trim();
                  if (joined.length >= 20) {
                    transcript = joined.slice(0, 14000);
                    transcriptSource = 'captions';
                    captionLanguage =
                      preferredTrack.name?.simpleText || preferredTrack.languageCode || 'auto';
                  }
                }
              }
            }
          }
        }
      }
    } catch {
      // Fall through to description / url_context fallback
    }

    // 3. Fallback: use real video description if present
    if (!transcript && description.length >= 40) {
      transcript = description.slice(0, 14000);
      transcriptSource = 'description';
      warning =
        'Public speech captions were unavailable for this video, so the video description was loaded. You can edit or add spoken notes before generating reels.';
    }

    // 4. Fallback: Gemini URL context to summarize public page content (without inventing spoken lines)
    if (!transcript && process.env.GEMINI_API_KEY) {
      try {
        const ctxInteraction = await createTextInteraction({
          system_instruction:
            'Extract only verifiable public details (title, topic, chapter outline, key points) available from the provided YouTube video page URL. Do not invent dialogue or fake quotes. Respond in concise plain text notes.',
          input: `Inspect this public YouTube video URL and summarize its real metadata, chapters, and description points if accessible: ${canonicalUrl}`,
          tools: [{ type: 'url_context' }],
        });
        const ctxText = ctxInteraction.output_text?.trim() || '';
        if (ctxText.length >= 40) {
          transcript = ctxText.slice(0, 14000);
          transcriptSource = 'url_context';
          warning =
            'No caption track was exposed directly, so notes were pulled from the public YouTube page. Review or expand the text before generating reels.';
        }
      } catch {
        // Ignore fallback failure and return metadata cleanly
      }
    }

    if (!title && !transcript) {
      res.status(404).json({
        error: 'Could not read details from that YouTube link. Check that the video is public or upload the video file directly.',
      });
      return;
    }

    if (!warning && !transcript) {
      warning =
        'Video details loaded, but no public captions were found. Paste the script/notes or upload the video file to auto-transcribe.';
    }

    res.json({
      videoId,
      canonicalUrl,
      title: title || `YouTube Video (${videoId})`,
      author,
      thumbnailUrl,
      durationSec,
      description,
      transcript,
      transcriptSource,
      captionLanguage,
      hasCaptions: transcriptSource === 'captions',
      warning,
    });
  } catch (error) {
    console.error('YouTube import error:', getErrorMessage(error));
    res.status(500).json({
      error: 'Unable to fetch that YouTube video right now. Please try again or upload the video file.',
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
