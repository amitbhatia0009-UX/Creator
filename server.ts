import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import fs from 'fs/promises';
import { createReadStream } from 'fs';
import { execFile, spawn } from 'child_process';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import {
  ALLOWED_SOCIAL_PROVIDERS,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  createPkcePair,
  deleteProviderSession,
  getRedirectUri,
  getSessionProviderToken,
  getSessionProviders,
  isAllowedRequestOrigin,
  isSocialOAuthProvider,
  renderOAuthCallbackHtml,
  saveProviderSession,
  type SocialOAuthProvider,
  type SocialProfile,
} from './server/oauthHelpers.ts';
import { renderSfxTrackWav, type ServerSfxCueInput } from './server/sfxSynth.ts';
import {
  buildBottomBarAssPath,
  buildRoundedRectAssPath,
  estimateBoldSansWidthPx,
  renderGradientOverlayPng,
  wrapTextByEstimatedWidth,
} from './server/overlayHelpers.ts';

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
// Nginx terminates TLS and forwards X-Forwarded-Proto: https; required for Secure cookies.
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));
app.use(cookieParser());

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

// --- Third-party OAuth 2.0 (Popup Authorization Code flow) for Instagram, LinkedIn & TikTok ---
const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

interface ProviderConfig {
  label: string;
  idEnv: string;
  secretEnv: string;
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
  developerPortalUrl: string;
  usesPkce?: boolean;
  usesClientKey?: boolean;
  authUrlEnv?: string;
  tokenUrlEnv?: string;
}

const SOCIAL_PROVIDER_CONFIG: Record<SocialOAuthProvider, ProviderConfig> = {
  facebook: {
    label: 'Facebook Reels',
    idEnv: 'FACEBOOK_CLIENT_ID',
    secretEnv: 'FACEBOOK_CLIENT_SECRET',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scope: 'pages_show_list,pages_read_engagement,pages_manage_posts',
    developerPortalUrl: 'https://developers.facebook.com/apps/',
  },
  mojo: {
    label: 'Mojo',
    idEnv: 'MOJO_CLIENT_ID',
    secretEnv: 'MOJO_CLIENT_SECRET',
    authorizeUrl: '',
    tokenUrl: '',
    authUrlEnv: 'MOJO_AUTHORIZE_URL',
    tokenUrlEnv: 'MOJO_TOKEN_URL',
    scope: 'creator.profile video.publish',
    developerPortalUrl: 'https://mojapp.in/',
  },
  instagram: {
    label: 'Instagram Reels',
    idEnv: 'INSTAGRAM_CLIENT_ID',
    secretEnv: 'INSTAGRAM_CLIENT_SECRET',
    authorizeUrl: 'https://www.instagram.com/oauth/authorize',
    tokenUrl: 'https://api.instagram.com/oauth/access_token',
    scope: 'instagram_business_basic,instagram_business_content_publish',
    developerPortalUrl: 'https://developers.facebook.com/apps/',
  },
  linkedin: {
    label: 'LinkedIn Video',
    idEnv: 'LINKEDIN_CLIENT_ID',
    secretEnv: 'LINKEDIN_CLIENT_SECRET',
    authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    scope: 'openid profile w_member_social',
    developerPortalUrl: 'https://www.linkedin.com/developers/apps',
  },
  tiktok: {
    label: 'TikTok',
    idEnv: 'TIKTOK_CLIENT_ID',
    secretEnv: 'TIKTOK_CLIENT_SECRET',
    authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
    tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    scope: 'user.info.basic,video.publish',
    developerPortalUrl: 'https://developers.tiktok.com/apps/',
    usesPkce: true,
    usesClientKey: true,
  },
  snapchat: {
    label: 'Snapchat Spotlight',
    idEnv: 'SNAPCHAT_CLIENT_ID',
    secretEnv: 'SNAPCHAT_CLIENT_SECRET',
    authorizeUrl: 'https://accounts.snapchat.com/accounts/oauth2/auth',
    tokenUrl: 'https://accounts.snapchat.com/accounts/oauth2/token',
    scope: 'snapchat-marketing-api',
    developerPortalUrl: 'https://developers.snap.com/manage/',
  },
};

function isSafeOAuthEndpointUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      /^169\.254\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return Boolean(host);
  } catch {
    return false;
  }
}

// In-memory runtime credential overrides (never persisted to disk or returned in GET responses).
// Environment variables from Settings > Secrets remain the recommended permanent configuration.
type CredentialPlatform = 'youtube' | SocialOAuthProvider;
const ALLOWED_CREDENTIAL_PLATFORMS = new Set<CredentialPlatform>([
  'facebook',
  'mojo',
  'youtube',
  'instagram',
  'linkedin',
  'tiktok',
  'snapchat',
]);
const runtimePlatformCreds = new Map<
  CredentialPlatform,
  {
    clientId?: string;
    clientSecret?: string;
    authorizeUrl?: string;
    tokenUrl?: string;
    scope?: string;
  }
>();

function getEffectiveProviderUrls(provider: SocialOAuthProvider): {
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
} {
  const cfg = SOCIAL_PROVIDER_CONFIG[provider];
  const override = runtimePlatformCreds.get(provider);
  const authorizeUrl =
    override?.authorizeUrl?.trim() ||
    (cfg.authUrlEnv ? process.env[cfg.authUrlEnv]?.trim() : '') ||
    cfg.authorizeUrl;
  const tokenUrl =
    override?.tokenUrl?.trim() ||
    (cfg.tokenUrlEnv ? process.env[cfg.tokenUrlEnv]?.trim() : '') ||
    cfg.tokenUrl;
  const scope = override?.scope?.trim() || cfg.scope;
  return { authorizeUrl, tokenUrl, scope };
}

const PLATFORM_CREDENTIAL_ENV_NAMES: Record<
  CredentialPlatform,
  { idEnv: string; secretEnv: string; authUrlEnv?: string; tokenUrlEnv?: string; label: string }
> = {
  facebook: { idEnv: 'FACEBOOK_CLIENT_ID', secretEnv: 'FACEBOOK_CLIENT_SECRET', label: 'Facebook Reels' },
  mojo: {
    idEnv: 'MOJO_CLIENT_ID',
    secretEnv: 'MOJO_CLIENT_SECRET',
    authUrlEnv: 'MOJO_AUTHORIZE_URL',
    tokenUrlEnv: 'MOJO_TOKEN_URL',
    label: 'Mojo',
  },
  youtube: { idEnv: 'YOUTUBE_CLIENT_ID', secretEnv: 'YOUTUBE_API_KEY', label: 'YouTube Shorts' },
  instagram: { idEnv: 'INSTAGRAM_CLIENT_ID', secretEnv: 'INSTAGRAM_CLIENT_SECRET', label: 'Instagram Reels' },
  linkedin: { idEnv: 'LINKEDIN_CLIENT_ID', secretEnv: 'LINKEDIN_CLIENT_SECRET', label: 'LinkedIn Video' },
  tiktok: { idEnv: 'TIKTOK_CLIENT_ID', secretEnv: 'TIKTOK_CLIENT_SECRET', label: 'TikTok' },
  snapchat: { idEnv: 'SNAPCHAT_CLIENT_ID', secretEnv: 'SNAPCHAT_CLIENT_SECRET', label: 'Snapchat Spotlight' },
};

function getEffectiveProviderCreds(provider: CredentialPlatform): {
  clientId: string;
  clientSecret: string;
  source: 'settings' | 'env' | 'none';
} {
  const names = PLATFORM_CREDENTIAL_ENV_NAMES[provider];
  const override = runtimePlatformCreds.get(provider);
  const envId = process.env[names.idEnv]?.trim() || '';
  const envSecret = process.env[names.secretEnv]?.trim() || '';
  const clientId = override?.clientId?.trim() || envId;
  const clientSecret = override?.clientSecret?.trim() || envSecret;
  const source: 'settings' | 'env' | 'none' =
    override?.clientId ||
    override?.clientSecret ||
    override?.authorizeUrl ||
    override?.tokenUrl ||
    override?.scope
      ? 'settings'
      : envId || envSecret
        ? 'env'
        : 'none';
  return { clientId, clientSecret, source };
}

function getMissingProviderSecrets(provider: SocialOAuthProvider): string[] {
  const cfg = SOCIAL_PROVIDER_CONFIG[provider];
  const { clientId, clientSecret } = getEffectiveProviderCreds(provider);
  const { authorizeUrl, tokenUrl } = getEffectiveProviderUrls(provider);
  const missing: string[] = [];
  if (!clientId) missing.push(cfg.idEnv);
  if (!clientSecret) missing.push(cfg.secretEnv);
  if (cfg.authUrlEnv && !authorizeUrl) missing.push(cfg.authUrlEnv);
  if (cfg.tokenUrlEnv && !tokenUrl) missing.push(cfg.tokenUrlEnv);
  return missing;
}

async function fetchSocialProfile(
  provider: SocialOAuthProvider,
  accessToken: string
): Promise<SocialProfile> {
  try {
    if (provider === 'facebook') {
      const resp = await fetchWithTimeout(
        `https://graph.facebook.com/v21.0/me?fields=id,name,picture&access_token=${encodeURIComponent(accessToken)}`,
        {},
        8000
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          id?: string;
          name?: string;
          picture?: { data?: { url?: string } };
        };
        const name = data.name?.trim() || 'Facebook Account';
        return {
          name,
          handle: name,
          avatarUrl: data.picture?.data?.url,
          profileUrl: data.id ? `https://www.facebook.com/${encodeURIComponent(data.id)}` : 'https://www.facebook.com/',
        };
      }
    } else if (provider === 'instagram') {
      const resp = await fetchWithTimeout(
        `https://graph.instagram.com/me?fields=id,username,profile_picture_url&access_token=${encodeURIComponent(accessToken)}`,
        {},
        8000
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          username?: string;
          id?: string;
          profile_picture_url?: string;
        };
        const username = data.username?.trim() || data.id?.trim() || 'instagram';
        return {
          name: username,
          handle: username.startsWith('@') ? username : `@${username}`,
          avatarUrl: data.profile_picture_url,
          profileUrl: `https://www.instagram.com/${encodeURIComponent(username.replace(/^@/, ''))}/`,
        };
      }
    } else if (provider === 'linkedin') {
      const resp = await fetchWithTimeout(
        'https://api.linkedin.com/v2/userinfo',
        { headers: { Authorization: `Bearer ${accessToken}` } },
        8000
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          name?: string;
          given_name?: string;
          picture?: string;
        };
        const name = data.name?.trim() || data.given_name?.trim() || 'LinkedIn Member';
        return {
          name,
          handle: name,
          avatarUrl: data.picture,
          profileUrl: 'https://www.linkedin.com/feed/',
        };
      }
    } else if (provider === 'tiktok') {
      const resp = await fetchWithTimeout(
        'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url',
        { headers: { Authorization: `Bearer ${accessToken}` } },
        8000
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          data?: { user?: { display_name?: string; avatar_url?: string; open_id?: string } };
        };
        const user = data.data?.user;
        const name = user?.display_name?.trim() || 'TikTok Creator';
        return {
          name,
          handle: name,
          avatarUrl: user?.avatar_url,
          profileUrl: 'https://www.tiktok.com/',
        };
      }
    } else if (provider === 'snapchat') {
      const resp = await fetchWithTimeout(
        'https://adsapi.snapchat.com/v1/me',
        { headers: { Authorization: `Bearer ${accessToken}` } },
        8000
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          me?: { display_name?: string; email?: string; organization_id?: string };
        };
        const name = data.me?.display_name?.trim() || 'Snapchat Creator';
        return {
          name,
          handle: name,
          profileUrl: 'https://www.snapchat.com/spotlight',
        };
      }
    } else if (provider === 'mojo') {
      return {
        name: 'Mojo Creator',
        handle: 'Connected',
        profileUrl: 'https://mojapp.in/',
      };
    }
  } catch (err) {
    console.warn(`Profile fetch warning for ${provider}:`, getErrorMessage(err));
  }
  return {
    name: SOCIAL_PROVIDER_CONFIG[provider].label,
    handle: 'Connected',
  };
}

app.get('/api/auth/url', (req, res) => {
  const rawProvider = typeof req.query['provider'] === 'string' ? req.query['provider'].trim().toLowerCase() : '';
  if (!isSocialOAuthProvider(rawProvider)) {
    res.status(400).json({
      error: 'Unsupported provider. Choose facebook, mojo, instagram, linkedin, tiktok, or snapchat.',
    });
    return;
  }

  const cfg = SOCIAL_PROVIDER_CONFIG[rawProvider];
  const { authorizeUrl, scope } = getEffectiveProviderUrls(rawProvider);
  const missingEnv = getMissingProviderSecrets(rawProvider);
  if (missingEnv.length > 0 || !authorizeUrl) {
    res.status(400).json({
      error: `Add ${missingEnv.join(', ')} in Settings > Secrets or Configure dialog to connect ${cfg.label}.`,
      setupRequired: true,
      missingEnv,
    });
    return;
  }

  const { clientId } = getEffectiveProviderCreds(rawProvider);
  const pkce = cfg.usesPkce ? createPkcePair() : null;
  const { state, nonce } = createOAuthState(rawProvider, pkce?.codeVerifier);

  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams();
  if (cfg.usesClientKey) {
    params.set('client_key', clientId);
  } else {
    params.set('client_id', clientId);
  }
  params.set('redirect_uri', getRedirectUri('/auth/callback'));
  params.set('response_type', 'code');
  params.set('scope', scope);
  params.set('state', state);
  if (pkce) {
    params.set('code_challenge', pkce.codeChallenge);
    params.set('code_challenge_method', 'S256');
  }

  res.json({ url: `${authorizeUrl}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const errorDesc =
    typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

  const consumed = consumeOAuthState(state, stateNonce);
  if (error || !code || !consumed) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          consumed?.provider,
          errorDesc || error || 'Invalid or expired authorization session.'
        )
      );
    return;
  }

  const { provider, codeVerifier } = consumed;
  const cfg = SOCIAL_PROVIDER_CONFIG[provider];
  const { clientId, clientSecret } = getEffectiveProviderCreds(provider);

  const { tokenUrl } = getEffectiveProviderUrls(provider);
  if (!clientId || !clientSecret || !tokenUrl) {
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, provider, `Missing ${cfg.idEnv}, ${cfg.secretEnv}, or token endpoint.`));
    return;
  }

  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: getRedirectUri('/auth/callback'),
    });
    if (cfg.usesClientKey) {
      body.set('client_key', clientId);
      body.set('client_secret', clientSecret);
    } else {
      body.set('client_id', clientId);
      body.set('client_secret', clientSecret);
    }
    if (codeVerifier) {
      body.set('code_verifier', codeVerifier);
    }

    const tokenResp = await fetchWithTimeout(
      tokenUrl,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      },
      12000
    );

    const tokenData = (await tokenResp.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
      error_message?: string;
      data?: { access_token?: string; refresh_token?: string; expires_in?: number };
    };

    const accessToken = tokenData.access_token || tokenData.data?.access_token;
    const refreshToken = tokenData.refresh_token || tokenData.data?.refresh_token;
    const expiresIn = tokenData.expires_in || tokenData.data?.expires_in;

    if (!tokenResp.ok || !accessToken) {
      throw new Error(
        tokenData.error_description || tokenData.error_message || tokenData.error || 'Token exchange failed'
      );
    }

    const profile = await fetchSocialProfile(provider, accessToken);
    const existingSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionId = saveProviderSession(existingSid, provider, {
      accessToken,
      refreshToken,
      expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : undefined,
      profile,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...SESSION_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true, provider));
  } catch (err) {
    console.error(`OAuth callback error (${provider}):`, getErrorMessage(err));
    // Never emit 502/503/504 (intercepted by proxy warmup page).
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, provider, 'Could not complete account connection.'));
  }
});

app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const connectedProfiles = getSessionProviders(sid);
  const providers = {} as Record<
    SocialOAuthProvider,
    {
      configured: boolean;
      connected: boolean;
      profile: SocialProfile | null;
      missingSecrets: string[];
      developerPortalUrl: string;
      scope: string;
      supportsDirectOAuth: boolean;
    }
  >;
  for (const p of ALLOWED_SOCIAL_PROVIDERS) {
    const cfg = SOCIAL_PROVIDER_CONFIG[p];
    const { authorizeUrl, tokenUrl, scope } = getEffectiveProviderUrls(p);
    const missingSecrets = getMissingProviderSecrets(p);
    const profile = connectedProfiles[p] || null;
    providers[p] = {
      configured: missingSecrets.length === 0 && Boolean(authorizeUrl && tokenUrl),
      connected: Boolean(profile),
      profile,
      missingSecrets,
      developerPortalUrl: cfg.developerPortalUrl,
      scope,
      supportsDirectOAuth: Boolean(authorizeUrl && tokenUrl),
    };
  }
  res.json({ providers });
});

// CSRF protection: enforce exact Origin header on all SameSite=None cookie mutations.
app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const rawProvider = (req.body as { provider?: unknown } | undefined)?.provider;
  const provider = isSocialOAuthProvider(rawProvider) ? rawProvider : undefined;
  const sessionCleared = deleteProviderSession(sid, provider);
  if (sessionCleared) {
    res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
  }
  res.json({ ok: true });
});

// Reset all connected OAuth platform sessions & session-level credentials cleanly.
app.post('/api/platforms/reset', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteProviderSession(sid);
  runtimePlatformCreds.clear();
  res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// Approval-gated upload readiness check & dispatch endpoint.
// Strictly rejects any upload request where manual approval has not been granted.
app.post('/api/platforms/upload-reel', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const body = (req.body || {}) as {
    reelId?: unknown;
    title?: unknown;
    description?: unknown;
    platforms?: unknown;
    approvalGranted?: unknown;
    scheduledDate?: unknown;
    scheduledTime?: unknown;
  };
  if (body.approvalGranted !== true) {
    res.status(403).json({
      error: 'Manual approval is required before uploading any reel to social platforms.',
    });
    return;
  }
  const platforms = Array.isArray(body.platforms)
    ? Array.from(
        new Set(
          body.platforms
            .map((p) => String(p).trim().toLowerCase())
            .filter((p) => ALLOWED_CREDENTIAL_PLATFORMS.has(p as CredentialPlatform))
        )
      ).slice(0, 7)
    : [];
  if (platforms.length === 0) {
    res.status(400).json({ error: 'Select at least one destination platform.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const results = platforms.map((platform) => {
    if (platform === 'youtube') {
      return {
        platform,
        connected: false,
        status: 'manual_export_required' as const,
        message: 'Upload YouTube Shorts directly from Saved videos after connecting your YouTube channel.',
      };
    }
    const socialProvider = platform as SocialOAuthProvider;
    const tokenRec = getSessionProviderToken(sid, socialProvider);
    const label = SOCIAL_PROVIDER_CONFIG[socialProvider].label;
    if (!tokenRec) {
      const missing = getMissingProviderSecrets(socialProvider);
      return {
        platform,
        connected: false,
        status: 'needs_connection' as const,
        message:
          missing.length > 0
            ? `Connect ${label} first (add ${missing.join(', ')} in Settings > Secrets).`
            : `Click Connect on ${label} in Platforms to authorize uploads.`,
      };
    }
    if (socialProvider === 'mojo') {
      return {
        platform,
        connected: true,
        status: 'manual_export_required' as const,
        message: `Approved for ${label}. Export the rendered MP4 from Saved videos and upload via your partner endpoint or Moj Creator app.`,
      };
    }
    return {
      platform,
      connected: true,
      status: 'ready_for_upload' as const,
      message: `${label} is connected (${tokenRec.profile.handle}) and approved. Export the final MP4 from Saved videos to complete publishing while direct server media upload finishes app review.`,
    };
  });
  res.json({ ok: true, results });
});

// Safe platform credential settings API (write-only secrets stored strictly in server memory; GET never returns raw keys).
app.get('/api/platforms/credentials', (_req, res) => {
  const redirectUri = getRedirectUri('/auth/callback');
  const credentials = Array.from(ALLOWED_CREDENTIAL_PLATFORMS).map((provider) => {
    const names = PLATFORM_CREDENTIAL_ENV_NAMES[provider];
    const eff = getEffectiveProviderCreds(provider);
    const idPreview =
      eff.clientId.length > 8
        ? `${eff.clientId.slice(0, 4)}…${eff.clientId.slice(-4)}`
        : eff.clientId
          ? '••••'
          : '';
    const urls =
      provider === 'youtube'
        ? { authorizeUrl: '', tokenUrl: '', scope: 'https://www.googleapis.com/auth/youtube.upload' }
        : getEffectiveProviderUrls(provider);
    return {
      provider,
      label: names.label,
      clientIdPreview: idPreview,
      hasClientId: Boolean(eff.clientId),
      hasClientSecret: Boolean(eff.clientSecret),
      authorizeUrl: urls.authorizeUrl,
      tokenUrl: urls.tokenUrl,
      scope: urls.scope,
      source: eff.source,
      idEnv: names.idEnv,
      secretEnv: names.secretEnv,
      authUrlEnv: names.authUrlEnv,
      tokenUrlEnv: names.tokenUrlEnv,
      redirectUri: provider === 'youtube' ? redirectUri.replace(/\/auth\/callback\/?$/, '') : redirectUri,
    };
  });
  res.json({ credentials });
});

app.post('/api/platforms/credentials', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const body = (req.body || {}) as {
    provider?: unknown;
    clientId?: unknown;
    clientSecret?: unknown;
    authorizeUrl?: unknown;
    tokenUrl?: unknown;
    scope?: unknown;
  };
  const rawProvider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
  if (!ALLOWED_CREDENTIAL_PLATFORMS.has(rawProvider as CredentialPlatform)) {
    res.status(400).json({ error: 'Unsupported platform.' });
    return;
  }
  const provider = rawProvider as CredentialPlatform;
  const existing = runtimePlatformCreds.get(provider) || {};

  const rawAuthUrl = typeof body.authorizeUrl === 'string' ? body.authorizeUrl.trim() : undefined;
  const rawTokenUrl = typeof body.tokenUrl === 'string' ? body.tokenUrl.trim() : undefined;

  if (rawAuthUrl && !isSafeOAuthEndpointUrl(rawAuthUrl)) {
    res.status(400).json({ error: 'Authorization URL must be a valid public https:// URL.' });
    return;
  }
  if (rawTokenUrl && !isSafeOAuthEndpointUrl(rawTokenUrl)) {
    res.status(400).json({ error: 'Token URL must be a valid public https:// URL.' });
    return;
  }

  const nextId =
    typeof body.clientId === 'string' && body.clientId.trim().length > 0
      ? body.clientId.trim().slice(0, 240)
      : existing.clientId;
  const nextSecret =
    typeof body.clientSecret === 'string' && body.clientSecret.trim().length > 0
      ? body.clientSecret.trim().slice(0, 400)
      : existing.clientSecret;
  const nextAuthUrl = rawAuthUrl ? rawAuthUrl.slice(0, 400) : existing.authorizeUrl;
  const nextTokenUrl = rawTokenUrl ? rawTokenUrl.slice(0, 400) : existing.tokenUrl;
  const nextScope =
    typeof body.scope === 'string' && body.scope.trim().length > 0
      ? body.scope.trim().slice(0, 400)
      : existing.scope;

  runtimePlatformCreds.set(provider, {
    clientId: nextId,
    clientSecret: nextSecret,
    authorizeUrl: nextAuthUrl,
    tokenUrl: nextTokenUrl,
    scope: nextScope,
  });

  const eff = getEffectiveProviderCreds(provider);
  const names = PLATFORM_CREDENTIAL_ENV_NAMES[provider];
  const urls =
    provider === 'youtube'
      ? { authorizeUrl: '', tokenUrl: '', scope: 'https://www.googleapis.com/auth/youtube.upload' }
      : getEffectiveProviderUrls(provider);
  const redirectUri = getRedirectUri('/auth/callback');
  res.json({
    ok: true,
    provider,
    label: names.label,
    hasClientId: Boolean(eff.clientId),
    hasClientSecret: Boolean(eff.clientSecret),
    authorizeUrl: urls.authorizeUrl,
    tokenUrl: urls.tokenUrl,
    scope: urls.scope,
    clientIdPreview:
      eff.clientId.length > 8
        ? `${eff.clientId.slice(0, 4)}…${eff.clientId.slice(-4)}`
        : eff.clientId
          ? '••••'
          : '',
    source: eff.source,
    idEnv: names.idEnv,
    secretEnv: names.secretEnv,
    authUrlEnv: names.authUrlEnv,
    tokenUrlEnv: names.tokenUrlEnv,
    redirectUri: provider === 'youtube' ? redirectUri.replace(/\/auth\/callback\/?$/, '') : redirectUri,
  });
});

app.delete('/api/platforms/credentials/:provider', (req, res) => {
  if (req.headers.origin && !isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const rawProvider = String(req.params.provider || '').trim().toLowerCase();
  if (!ALLOWED_CREDENTIAL_PLATFORMS.has(rawProvider as CredentialPlatform)) {
    res.status(400).json({ error: 'Unsupported platform.' });
    return;
  }
  runtimePlatformCreds.delete(rawProvider as CredentialPlatform);
  res.json({ ok: true });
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
    const { title, transcript, durationSec, targetCount, targetDurationSec, startSec, monthKey } = req.body as {
      title?: string;
      transcript?: string;
      durationSec?: number;
      targetCount?: number;
      targetDurationSec?: number;
      startSec?: number;
      monthKey?: string;
    };

    if (!transcript || typeof transcript !== 'string' || transcript.trim().length < 15) {
      res.status(400).json({
        error: 'Provide a transcript or video summary of at least 15 characters to generate reels.',
      });
      return;
    }

    const safeTitle = (typeof title === 'string' && title.trim() ? title.trim() : 'Untitled Long Video').slice(0, 140);
    const safeDuration = typeof durationSec === 'number' && durationSec >= 5 ? Math.min(durationSec, 14400) : 600;
    const count = typeof targetCount === 'number' ? Math.max(1, Math.min(20, Math.round(targetCount))) : 4;
    const safeStartSec =
      typeof startSec === 'number' && Number.isFinite(startSec)
        ? Math.max(0, Math.min(Math.max(0, Math.floor(safeDuration - 5)), Math.round(startSec)))
        : 0;
    const remainingDuration = Math.max(5, Math.round(safeDuration - safeStartSec));
    const requestedDur =
      typeof targetDurationSec === 'number' && Number.isFinite(targetDurationSec)
        ? Math.max(5, Math.min(120, Math.round(targetDurationSec)))
        : 30;
    const effectiveTargetDur = Math.min(requestedDur, remainingDuration);
    const minReelDur = Math.max(5, Math.min(effectiveTargetDur, Math.round(effectiveTargetDur * 0.85)));
    const maxReelDur = Math.min(120, Math.min(Math.max(effectiveTargetDur, remainingDuration), Math.round(effectiveTargetDur * 1.15) || effectiveTargetDur));
    const activeMonth = typeof monthKey === 'string' && /^\d{4}-\d{2}$/.test(monthKey)
      ? monthKey
      : new Date().toISOString().slice(0, 7);
    const captionLineTarget =
      effectiveTargetDur <= 18
        ? '3 to 5'
        : effectiveTargetDur <= 35
          ? '5 to 7'
          : effectiveTargetDur <= 65
            ? '7 to 10'
            : '10 to 14';
    const startRule =
      safeStartSec > 0
        ? `starting at or after ${safeStartSec} seconds (the first reel should begin at ${safeStartSec} seconds, and all clips must stay within ${safeStartSec} to ${safeDuration} seconds)`
        : `within 0 to ${safeDuration} seconds`;

    const systemInstruction = `You are a senior short-form viral video editor and retention strategist (OpusClip-caliber).
Analyze the long-form video title, duration, and transcript carefully to identify the ${count} STRONGEST moments most likely to earn high views, completion rate, shares, and likes (scroll-stopping opening hooks, contrarian takes, emotional highs, concrete frameworks, surprising stats, or crisp story arcs).
Rank them from strongest engagement potential to next strongest.
For each reel (TARGET DURATION: ${effectiveTargetDur} seconds, acceptable range ${minReelDur} to ${maxReelDur} seconds), produce:
- A crisp, high-retention editorial title (max 65 chars)
- A punchy scroll-stopping opening hook line (max 110 chars)
- A concise social post description with 3-4 relevant hashtags (max 280 chars)
- engagementReason: 1 short sentence (max 110 chars) explaining why this specific moment earns more views and likes
- startSec and endSec ${startRule}, with endSec - startSec close to ${effectiveTargetDur} seconds (between ${minReelDur} and ${maxReelDur})
- ${captionLineTarget} sequential timed caption segments spanning from 0 to (endSec - startSec), each concise (4 to 8 words) for rapid vertical reel reading, plus one emphasisWord from that line
- recommendedPlatforms chosen from ["facebook", "mojo", "instagram", "youtube", "tiktok", "linkedin", "snapchat"]
- suggestedDay (integer 1 to 28) spread cleanly across ${activeMonth}
- suggestedTime in HH:MM 24-hour format (e.g. "09:30", "12:15", "18:00")
Avoid clickbait spam, fake hype, or emojis.`;

    const interaction = await createTextInteraction({
      system_instruction: systemInstruction,
      input: `Video Title: ${safeTitle}\nSource Duration: ${safeDuration} seconds\nStart Offset: ${safeStartSec} seconds\nTarget Reel Duration: ${effectiveTargetDur} seconds\nTarget Month: ${activeMonth}\n\nTranscript / Source Notes:\n${transcript.slice(0, 12000)}`,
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

// Automatically split a long-form video transcript into sequential thematic chapters with timestamps
app.post('/api/ai/generate-chapters', async (req, res) => {
  try {
    const { title, transcript, durationSec, targetChapters } = req.body as {
      title?: string;
      transcript?: string;
      durationSec?: number;
      targetChapters?: number;
    };

    if (!transcript || typeof transcript !== 'string' || transcript.trim().length < 15) {
      res.status(400).json({
        error: 'Provide a transcript or video summary of at least 15 characters to generate chapters.',
      });
      return;
    }

    const safeTitle = (typeof title === 'string' && title.trim() ? title.trim() : 'Untitled Long Video').slice(0, 140);
    const safeDuration =
      typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec >= 10
        ? Math.min(Math.round(durationSec), 14400)
        : 600;
    const requestedCount =
      typeof targetChapters === 'number' && Number.isFinite(targetChapters) && targetChapters >= 3
        ? Math.max(3, Math.min(15, Math.round(targetChapters)))
        : 0;

    const countGuidance =
      requestedCount > 0
        ? `Split the video into EXACTLY ${requestedCount} chronological, non-overlapping thematic chapters.`
        : safeDuration <= 180
          ? 'Split the video into 3 to 5 chronological, non-overlapping thematic chapters.'
          : safeDuration <= 900
            ? 'Split the video into 5 to 8 chronological, non-overlapping thematic chapters.'
            : 'Split the video into 7 to 12 chronological, non-overlapping thematic chapters.';

    const systemInstruction = `You are a senior video producer and YouTube chapter editor.
Analyze the long-form video title, total duration, and transcript to split the video into clear thematic highlights with accurate sequential timestamps.
Rules:
- ${countGuidance}
- Chapter 1 MUST start at startSec = 0.
- Each subsequent chapter starts exactly where the previous chapter ended (no gaps or overlaps).
- The final chapter MUST end at endSec = ${safeDuration}.
- Each chapter title should be concise and scannable (3 to 7 words, max 52 chars).
- theme: 1 to 2 words describing the section type (e.g. "Intro", "Core insight", "Framework", "Story", "Tutorial", "Case study", "Mistakes", "Q&A", "Takeaway").
- summary: 1 crisp sentence (max 125 chars) summarizing what viewers learn in that chapter.
- hookIdea: 1 short punchy opening hook line (max 95 chars) if someone cuts this chapter into a vertical reel.
Avoid emojis, fluff, or clickbait spam.`;

    const interaction = await createTextInteraction({
      system_instruction: systemInstruction,
      input: `Video Title: ${safeTitle}\nTotal Duration: ${safeDuration} seconds\n\nTranscript / Source Notes:\n${transcript.slice(0, 14000)}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            chapters: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  theme: { type: 'string' },
                  startSec: { type: 'number' },
                  endSec: { type: 'number' },
                  summary: { type: 'string' },
                  hookIdea: { type: 'string' },
                },
                required: ['title', 'theme', 'startSec', 'endSec', 'summary', 'hookIdea'],
              },
            },
          },
          required: ['chapters'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'AI chapter generator returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      chapters?: Array<{
        title?: string;
        theme?: string;
        startSec?: number;
        endSec?: number;
        summary?: string;
        hookIdea?: string;
      }>;
    };
    const rawList = Array.isArray(parsed.chapters) ? parsed.chapters : [];
    if (rawList.length === 0) {
      res.status(502).json({ error: 'No chapters could be generated from this transcript.' });
      return;
    }

    // Normalize timestamps to guarantee strictly sequential, non-overlapping coverage from 0 to safeDuration
    const sorted = rawList
      .map((item, idx) => ({
        title: String(item?.title || `Chapter ${idx + 1}`).trim().slice(0, 60),
        theme: String(item?.theme || 'Highlight').trim().slice(0, 28),
        rawStart: Math.max(0, Math.min(safeDuration, Number(item?.startSec) || 0)),
        rawEnd: Math.max(0, Math.min(safeDuration, Number(item?.endSec) || 0)),
        summary: String(item?.summary || '').trim().slice(0, 160),
        hookIdea: String(item?.hookIdea || '').trim().slice(0, 120),
      }))
      .sort((a, b) => a.rawStart - b.rawStart);

    const minLen = Math.max(2, Math.floor(safeDuration / (sorted.length * 4)));
    const normalized = sorted.map((item, idx) => {
      const startSec = idx === 0 ? 0 : Math.min(safeDuration - 1, Math.max(0, Math.round(item.rawStart)));
      const nextStart =
        idx < sorted.length - 1
          ? Math.max(startSec + minLen, Math.min(safeDuration - (sorted.length - 1 - idx), Math.round(sorted[idx + 1].rawStart)))
          : safeDuration;
      const endSec = idx === sorted.length - 1 ? safeDuration : nextStart;
      return {
        id: `ch_${idx + 1}_${startSec}`,
        title: item.title,
        theme: item.theme,
        startSec,
        endSec,
        summary: item.summary,
        hookIdea: item.hookIdea,
      };
    });

    // Enforce exact continuity if any midpoint pushed forward
    for (let i = 1; i < normalized.length; i += 1) {
      normalized[i].startSec = normalized[i - 1].endSec;
      if (i === normalized.length - 1) {
        normalized[i].endSec = safeDuration;
      } else if (normalized[i].endSec <= normalized[i].startSec) {
        normalized[i].endSec = Math.min(safeDuration, normalized[i].startSec + minLen);
      }
    }

    res.json({ chapters: normalized, durationSec: safeDuration });
  } catch (error) {
    console.error('Generate chapters error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('Could not generate chapters', error),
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
- recommendedPlatforms from ["facebook", "mojo", "instagram", "youtube", "tiktok", "linkedin", "snapchat"].
- recommendedAnimation from ["pop", "slide_up", "bounce", "karaoke", "typewriter", "fade"].
- recommendedPreset from ["clean_box", "box_highlight", "bold_outline", "outline_highlight", "highlight_active", "minimal_shadow", "neon_glow", "frosted_glass", "accent_box", "cinema_strip"].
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
- Valid preset values: ["clean_box", "box_highlight", "bold_outline", "outline_highlight", "highlight_active", "minimal_shadow", "neon_glow", "frosted_glass", "accent_box", "cinema_strip"].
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

// Voice Dubbing: translate timed captions + optionally analyze recorded voice reference sample + synthesize WAV voiceover
app.post('/api/ai/dub-reel', async (req, res) => {
  try {
    const {
      captions,
      targetLanguage,
      languageCode,
      voice,
      speakingStyle,
      voiceSampleBase64,
      voiceSampleMimeType,
    } = req.body as {
      captions?: Array<{ startSec: number; endSec: number; text: string; emphasisWord?: string }>;
      targetLanguage?: string;
      languageCode?: string;
      voice?: string;
      speakingStyle?: string;
      voiceSampleBase64?: string;
      voiceSampleMimeType?: string;
    };

    if (!Array.isArray(captions) || captions.length === 0) {
      res.status(400).json({ error: 'No captions available to dub. Add at least one caption line first.' });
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
    const userStyle = (typeof speakingStyle === 'string' && speakingStyle.trim()
      ? speakingStyle.trim()
      : 'Natural, confident creator narration'
    ).slice(0, 120);

    // Optional Step 0: Analyze recorded voice reference sample so delivery matches the user's real pacing & tone
    let matchedStyle = '';
    if (typeof voiceSampleBase64 === 'string' && voiceSampleBase64.length > 200 && voiceSampleBase64.length <= 6_500_000) {
      const cleanMime =
        typeof voiceSampleMimeType === 'string' && voiceSampleMimeType.startsWith('audio/')
          ? voiceSampleMimeType.split(';')[0].trim()
          : 'audio/webm';
      try {
        const styleAnalysis = await ai.interactions.create({
          model: 'gemini-helium',
          input: [
            {
              type: 'audio',
              mime_type: cleanMime,
              data: voiceSampleBase64,
            },
            {
              type: 'text',
              text: 'Listen to this short creator voice reference. In 1 concise sentence (max 18 words), describe the speaking style, pacing, energy, warmth, and cadence so a voice actor can match it. Output ONLY the style description.',
            },
          ],
          store: false,
        });
        const detected = (styleAnalysis.output_text || '').replace(/\s+/g, ' ').trim();
        if (detected && !/\b(no speech|no voice|silence only|no human)\b/i.test(detected)) {
          matchedStyle = detected.slice(0, 140);
        }
      } catch (sampleErr) {
        console.warn('Voice sample style analysis skipped:', getErrorMessage(sampleErr));
      }
    }

    const combinedStyle = matchedStyle
      ? `${matchedStyle}. Additional note: ${userStyle}`.slice(0, 220)
      : userStyle;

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

    let dubbedCaptions = captions;
    try {
      const parsed = JSON.parse(translation.output_text?.trim() || '{"captions":[]}') as {
        captions?: Array<{ startSec: number; endSec: number; text: string; emphasisWord: string }>;
      };
      if (Array.isArray(parsed.captions) && parsed.captions.length > 0) {
        dubbedCaptions = parsed.captions;
      }
    } catch {
      dubbedCaptions = captions;
    }

    const fullScript = dubbedCaptions.map((c) => c.text).filter(Boolean).join(' ').slice(0, 2200).trim();
    if (!fullScript) {
      res.status(400).json({ error: 'Captions contain no spoken text to dub.' });
      return;
    }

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
              style: combinedStyle,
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
      matchedStyle: matchedStyle || undefined,
    });
  } catch (error) {
    console.error('Voice dubbing error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('Voice dubbing failed', error),
    });
  }
});

// Automated B-roll finder: analyzes caption highlights with Gemini and fetches real stock photos/footage
type BrollMediaType = 'image' | 'video' | 'vector';
type BrollPreference = 'mix' | 'photo' | 'video' | 'vector';

interface StockCandidate {
  mediaType: BrollMediaType;
  url: string;
  thumbnailUrl: string;
  title: string;
  source: string;
  keyword?: string;
}

async function searchIconifyVectors(query: string, limit = 6): Promise<StockCandidate[]> {
  const cleanQuery = query.replace(/[^a-zA-Z0-9\s-]/g, ' ').trim();
  if (!cleanQuery) return [];
  const tryQueries = [cleanQuery];
  const firstWord = cleanQuery.split(/\s+/)[0];
  if (firstWord && firstWord.length >= 3 && firstWord !== cleanQuery) {
    tryQueries.push(firstWord);
  }
  const out: StockCandidate[] = [];
  const seen = new Set<string>();

  for (const q of tryQueries) {
    if (out.length >= limit) break;
    try {
      const r = await fetch(
        `https://api.iconify.design/search?query=${encodeURIComponent(q)}&prefixes=noto,openmoji,twemoji,fluent-emoji-flat,lucide&limit=${Math.max(4, limit)}`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (!r.ok) continue;
      const d = (await r.json()) as { icons?: string[] };
      for (const iconId of d.icons || []) {
        if (seen.has(iconId) || !iconId.includes(':')) continue;
        seen.add(iconId);
        const [prefix, name] = iconId.split(':');
        if (!prefix || !name) continue;
        const svgUrl = `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg?width=512`;
        out.push({
          mediaType: 'vector',
          url: svgUrl,
          thumbnailUrl: svgUrl,
          title: name.replace(/[-_]+/g, ' ').slice(0, 60),
          source: 'Iconify (Free SVG)',
          keyword: q,
        });
        if (out.length >= limit) break;
      }
    } catch {
      // ignore timeout/network error
    }
  }
  return out;
}

async function searchPexelsBroll(
  query: string,
  prefer: BrollPreference
): Promise<StockCandidate[]> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey || prefer === 'vector') return [];
  const out: StockCandidate[] = [];
  const headers = { Authorization: apiKey };

  if (prefer === 'video' || prefer === 'mix') {
    try {
      const r = await fetch(
        `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=3`,
        { headers, signal: AbortSignal.timeout(5000) }
      );
      if (r.ok) {
        const d = (await r.json()) as {
          videos?: Array<{
            id: number;
            image: string;
            url: string;
            video_files?: Array<{ link: string; file_type: string; width: number }>;
          }>;
        };
        for (const v of d.videos || []) {
          const mp4 = (v.video_files || [])
            .filter((f) => f.file_type === 'video/mp4' && f.width <= 1280)
            .sort((a, b) => b.width - a.width)[0];
          if (mp4?.link) {
            out.push({
              mediaType: 'video',
              url: mp4.link,
              thumbnailUrl: v.image,
              title: query,
              source: 'Pexels',
            });
          }
        }
      }
    } catch {
      // ignore provider failure
    }
  }

  if (prefer === 'photo' || prefer === 'mix') {
    try {
      const r = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=3`,
        { headers, signal: AbortSignal.timeout(5000) }
      );
      if (r.ok) {
        const d = (await r.json()) as {
          photos?: Array<{ alt?: string; src?: { large?: string; medium?: string } }>;
        };
        for (const p of d.photos || []) {
          if (p.src?.large) {
            out.push({
              mediaType: 'image',
              url: p.src.large,
              thumbnailUrl: p.src.medium || p.src.large,
              title: (p.alt || query).slice(0, 80),
              source: 'Pexels',
            });
          }
        }
      }
    } catch {
      // ignore provider failure
    }
  }
  return out;
}

async function searchPixabayBroll(
  query: string,
  prefer: BrollPreference
): Promise<StockCandidate[]> {
  const apiKey = process.env.PIXABAY_API_KEY;
  if (!apiKey) return [];
  const out: StockCandidate[] = [];

  if (prefer === 'video' || prefer === 'mix') {
    try {
      const r = await fetch(
        `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&per_page=3`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (r.ok) {
        const d = (await r.json()) as {
          hits?: Array<{
            tags?: string;
            videos?: { medium?: { url: string; thumbnail?: string }; small?: { url: string; thumbnail?: string } };
          }>;
        };
        for (const h of d.hits || []) {
          const clip = h.videos?.medium?.url ? h.videos.medium : h.videos?.small;
          if (clip?.url) {
            out.push({
              mediaType: 'video',
              url: clip.url,
              thumbnailUrl: clip.thumbnail || '',
              title: (h.tags || query).slice(0, 80),
              source: 'Pixabay',
            });
          }
        }
      }
    } catch {
      // ignore provider failure
    }
  }

  if (prefer === 'photo' || prefer === 'mix') {
    try {
      const r = await fetch(
        `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&image_type=photo&per_page=3`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (r.ok) {
        const d = (await r.json()) as {
          hits?: Array<{ tags?: string; largeImageURL?: string; webformatURL?: string }>;
        };
        for (const h of d.hits || []) {
          const url = h.largeImageURL || h.webformatURL;
          if (url) {
            out.push({
              mediaType: 'image',
              url,
              thumbnailUrl: h.webformatURL || url,
              title: (h.tags || query).slice(0, 80),
              source: 'Pixabay',
            });
          }
        }
      }
    } catch {
      // ignore provider failure
    }
  }
  if (prefer === 'vector' || prefer === 'mix') {
    try {
      const r = await fetch(
        `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&image_type=vector&per_page=4`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (r.ok) {
        const d = (await r.json()) as {
          hits?: Array<{ tags?: string; largeImageURL?: string; webformatURL?: string }>;
        };
        for (const h of d.hits || []) {
          const url = h.largeImageURL || h.webformatURL;
          if (url) {
            out.push({
              mediaType: 'vector',
              url,
              thumbnailUrl: h.webformatURL || url,
              title: (h.tags || query).slice(0, 80),
              source: 'Pixabay Vectors',
              keyword: query,
            });
          }
        }
      }
    } catch {
      // ignore provider failure
    }
  }
  return out;
}

async function searchArchiveBroll(
  query: string,
  prefer: BrollPreference
): Promise<StockCandidate[]> {
  if (prefer === 'vector') return [];
  const cleanTokens = query
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 3);
  if (cleanTokens.length === 0) return [];
  const expr = cleanTokens.map((t) => encodeURIComponent(t)).join('+OR+');
  const out: StockCandidate[] = [];

  if (prefer === 'video' || prefer === 'mix') {
    try {
      const r = await fetch(
        `https://archive.org/advancedsearch.php?q=(title:(${expr}))+AND+mediatype:movies+AND+collection:prelinger&fl[]=identifier,title&sort[]=downloads+desc&rows=3&output=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (r.ok) {
        const d = (await r.json()) as { response?: { docs?: Array<{ identifier?: string; title?: string }> } };
        const docs = (d.response?.docs || []).slice(0, 2);
        for (const doc of docs) {
          if (!doc.identifier) continue;
          try {
            const mr = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, {
              signal: AbortSignal.timeout(4500),
            });
            if (!mr.ok) continue;
            const md = (await mr.json()) as { files?: Array<{ name?: string; size?: string }> };
            const mp4 = (md.files || [])
              .filter((f) => typeof f.name === 'string' && /\.mp4$/i.test(f.name))
              .sort((a, b) => Number(a.size || 9e9) - Number(b.size || 9e9))[0];
            if (mp4?.name) {
              out.push({
                mediaType: 'video',
                url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(mp4.name)}`,
                thumbnailUrl: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
                title: String(doc.title || query).slice(0, 80),
                source: 'Internet Archive',
              });
            }
          } catch {
            // skip unreadable metadata
          }
        }
      }
    } catch {
      // ignore timeout
    }
  }

  if (prefer === 'photo' || prefer === 'mix' || out.length === 0) {
    try {
      const r = await fetch(
        `https://archive.org/advancedsearch.php?q=(title:(${expr}))+AND+mediatype:image+AND+NOT+format:PDF&fl[]=identifier,title&sort[]=downloads+desc&rows=4&output=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (r.ok) {
        const d = (await r.json()) as { response?: { docs?: Array<{ identifier?: string; title?: string }> } };
        for (const doc of (d.response?.docs || []).slice(0, 3)) {
          if (!doc.identifier) continue;
          try {
            const mr = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, {
              signal: AbortSignal.timeout(4000),
            });
            if (!mr.ok) continue;
            const md = (await mr.json()) as { files?: Array<{ name?: string; size?: string }> };
            const img = (md.files || []).find(
              (f) =>
                typeof f.name === 'string' &&
                /\.(jpe?g|png|webp)$/i.test(f.name) &&
                !/_thumb|__ia_thumb/i.test(f.name) &&
                Number(f.size || 0) >= 12000 &&
                Number(f.size || 0) <= 6_000_000
            );
            const fallbackThumb = `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`;
            const fullUrl = img?.name
              ? `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(img.name)}`
              : fallbackThumb;
            out.push({
              mediaType: 'image',
              url: fullUrl,
              thumbnailUrl: fallbackThumb,
              title: String(doc.title || query).slice(0, 80),
              source: 'Internet Archive',
            });
          } catch {
            // skip unreadable metadata
          }
        }
      }
    } catch {
      // ignore timeout
    }
  }

  return out;
}

function dedupeStockCandidates(items: StockCandidate[]): StockCandidate[] {
  const seen = new Set<string>();
  const out: StockCandidate[] = [];
  for (const item of items) {
    if (!item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

async function searchFreeStockMedia(
  query: string,
  prefer: BrollPreference
): Promise<{ items: StockCandidate[]; sources: string[] }> {
  const tasks: Promise<StockCandidate[]>[] = [];
  const usedSources = new Set<string>();

  if (prefer !== 'vector') {
    if (process.env.PEXELS_API_KEY) {
      usedSources.add('Pexels');
      tasks.push(searchPexelsBroll(query, prefer));
    }
    if (process.env.PIXABAY_API_KEY) {
      usedSources.add('Pixabay');
      tasks.push(searchPixabayBroll(query, prefer));
    }
    usedSources.add('Internet Archive');
    tasks.push(searchArchiveBroll(query, prefer));
  } else if (process.env.PIXABAY_API_KEY) {
    usedSources.add('Pixabay Vectors');
    tasks.push(searchPixabayBroll(query, 'vector'));
  }

  if (prefer === 'vector' || prefer === 'mix') {
    usedSources.add('Iconify (Free SVG)');
    tasks.push(searchIconifyVectors(query, prefer === 'vector' ? 12 : 6));
  }

  const settled = await Promise.all(tasks);
  const items = dedupeStockCandidates(
    settled.flat().map((it) => ({ ...it, keyword: it.keyword || query }))
  );
  return { items, sources: Array.from(usedSources) };
}

// Direct free stock media search (images, vectors, and videos) for the B-roll browser
app.post('/api/broll/search', async (req, res) => {
  try {
    const { query, mediaType } = req.body as {
      query?: string;
      mediaType?: 'all' | 'mix' | 'photo' | 'video' | 'vector';
    };
    const cleanQuery = String(query || '').trim().slice(0, 80);
    if (!cleanQuery) {
      res.status(400).json({ error: 'Enter a keyword to search free stock images, vectors, and videos.' });
      return;
    }
    const prefer: BrollPreference =
      mediaType === 'photo' || mediaType === 'video' || mediaType === 'vector'
        ? mediaType
        : 'mix';

    const { items, sources } = await searchFreeStockMedia(cleanQuery, prefer);
    res.json({
      items,
      provider: sources.join(' + ') || 'Free Stock Library',
      query: cleanQuery,
    });
  } catch (error) {
    console.error('Free stock search error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('Stock media search failed', error),
    });
  }
});

app.post('/api/ai/find-broll', async (req, res) => {
  try {
    const {
      title,
      captions,
      durationSec,
      mediaPreference,
    } = req.body as {
      title?: string;
      captions?: Array<{ startSec: number; endSec: number; text: string; emphasisWord?: string }>;
      durationSec?: number;
      mediaPreference?: BrollPreference;
    };

    if (!Array.isArray(captions) || captions.length === 0) {
      res.status(400).json({ error: 'Add captions first so the B-roll finder can analyze highlight keywords.' });
      return;
    }

    const safeDur = Math.max(5, Math.min(180, Number(durationSec) || 30));
    const prefer: BrollPreference =
      mediaPreference === 'photo' || mediaPreference === 'video' || mediaPreference === 'vector'
        ? mediaPreference
        : 'mix';

    // Step 1: Gemini keyword & cutaway timing extraction from caption highlights
    const analysis = await createTextInteraction({
      system_instruction:
        'You are a short-form video editor choosing B-roll cutaways. Analyze the timed captions and pick 2 to 4 strong visual moments spaced cleanly across the video. For each moment return a concrete visual keyword (1-2 words), a short stock-search query (2-3 simple concrete nouns/verbs like "coffee laptop", "city street", "microphone studio"), preferredType ("video", "photo", or "vector"), startSec, endSec (2.0-4.5s window strictly within the video duration), captionText, and a brief reason.',
      input: JSON.stringify({
        title: String(title || '').slice(0, 120),
        durationSec: safeDur,
        captions: captions.slice(0, 40),
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            moments: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  keyword: { type: 'string' },
                  query: { type: 'string' },
                  preferredType: { type: 'string', enum: ['video', 'photo', 'vector'] },
                  startSec: { type: 'number' },
                  endSec: { type: 'number' },
                  captionText: { type: 'string' },
                  reason: { type: 'string' },
                },
                required: ['keyword', 'query', 'preferredType', 'startSec', 'endSec', 'captionText', 'reason'],
              },
            },
          },
          required: ['moments'],
        },
      },
    });

    const parsed = JSON.parse(analysis.output_text?.trim() || '{"moments":[]}') as {
      moments?: Array<{
        keyword: string;
        query: string;
        preferredType: BrollMediaType;
        startSec: number;
        endSec: number;
        captionText: string;
        reason: string;
      }>;
    };

    const rawMoments = Array.isArray(parsed.moments) ? parsed.moments.slice(0, 5) : [];
    if (rawMoments.length === 0) {
      res.status(422).json({ error: 'Could not identify strong visual highlight moments from these captions.' });
      return;
    }

    // Step 2: Resolve real free stock images, vectors, and videos for each moment in parallel
    const libraryPool: StockCandidate[] = [];
    const providerSet = new Set<string>();
    const resolved = await Promise.all(
      rawMoments.map(async (m, idx) => {
        const startSec = Number(Math.max(0, Math.min(safeDur - 1.5, Number(m.startSec) || idx * 4)).toFixed(2));
        const endSec = Number(
          Math.max(startSec + 1.5, Math.min(safeDur, Number(m.endSec) || startSec + 3)).toFixed(2)
        );
        const query = String(m.query || m.keyword || 'workspace').trim().slice(0, 60);
        const keywordLabel = String(m.keyword || query).slice(0, 32);

        const searchMode: BrollPreference = prefer === 'mix' ? 'mix' : prefer;
        const { items: rawItems, sources } = await searchFreeStockMedia(query, searchMode);
        sources.forEach((s) => providerSet.add(s));
        let candidates = rawItems;

        if (candidates.length === 0 && m.keyword && m.keyword !== query) {
          const fallback = await searchFreeStockMedia(m.keyword, 'mix');
          fallback.sources.forEach((s) => providerSet.add(s));
          candidates = fallback.items;
        }

        // Collect all fetched items into the browsable free stock library
        for (const cand of candidates) {
          libraryPool.push({ ...cand, keyword: keywordLabel });
        }

        // Pick primary respecting explicit user preference (or AI preferredType in mix mode)
        const targetType: BrollMediaType =
          prefer === 'vector'
            ? 'vector'
            : prefer === 'video'
              ? 'video'
              : prefer === 'photo'
                ? 'image'
                : m.preferredType === 'vector'
                  ? 'vector'
                  : m.preferredType === 'video'
                    ? 'video'
                    : 'image';

        const primary =
          candidates.find((c) => c.mediaType === targetType) || candidates[0];
        if (!primary) return null;

        return {
          id: `broll_${Date.now()}_${idx}`,
          keyword: keywordLabel,
          query,
          captionText: String(m.captionText || '').slice(0, 180),
          reason: String(m.reason || '').slice(0, 160),
          startSec,
          endSec,
          mediaType: primary.mediaType,
          url: primary.url,
          thumbnailUrl: primary.thumbnailUrl || primary.url,
          title: primary.title,
          source: primary.source,
          enabled: true,
          alternates: candidates.filter((c) => c.url !== primary.url).slice(0, 6),
        };
      })
    );

    const clips = resolved.filter((item): item is NonNullable<typeof item> => item !== null);
    const library = dedupeStockCandidates(libraryPool).slice(0, 36);
    if (clips.length === 0 && library.length === 0) {
      res.status(404).json({
        error: 'No matching stock media found for these caption keywords. Try searching a simpler keyword or uploading custom B-roll.',
      });
      return;
    }

    res.json({
      clips,
      library,
      keywords: rawMoments.map((m) => String(m.keyword || m.query).slice(0, 32)).filter(Boolean),
      provider: Array.from(providerSet).join(' + ') || 'Free Stock Library',
    });
  } catch (error) {
    console.error('B-roll finder error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('B-roll search failed', error),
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
      system_instruction: `You are a YouTube packaging strategist. Create 3 distinct high-CTR thumbnail text concepts for a video. Each headline must be 2 to 4 punchy words (no clickbait spam, no emojis), paired with a short 2-3 word kicker badge, a short 4-8 word subtext line, a recommended template id from ["split_impact", "split_right", "editorial_dark", "bold_center", "spotlight_left", "spotlight_right", "top_banner", "bottom_banner", "framed_card", "split_vertical", "magazine_cover", "side_stripe", "corner_badge", "cinema_bars"], and a high-contrast hex accent color.`,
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
                  subtext: { type: 'string' },
                  template: { type: 'string' },
                  accentColor: { type: 'string' },
                },
                required: ['headline', 'kicker', 'subtext', 'template', 'accentColor'],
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

// Safe same-origin proxy for allowlisted external thumbnail hosts so Canvas exports never taint
app.get('/api/media/thumbnail-proxy', async (req, res) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const safeUrl = isAllowedThumbnailUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'Unsupported or disallowed thumbnail URL.' });
      return;
    }
    const upstream = await fetch(safeUrl, { signal: AbortSignal.timeout(7000) });
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: 'Could not fetch upstream thumbnail.' });
      return;
    }
    const ct = (upstream.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
    if (!ct.startsWith('image/')) {
      res.status(415).json({ error: 'Upstream URL did not return an image.' });
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > 10 * 1024 * 1024) {
      res.status(413).json({ error: 'Image too large to proxy.' });
      return;
    }
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  } catch (error) {
    res.status(502).json({ error: formatClientError('Thumbnail proxy failed', error) });
  }
});

// AI Auto Thumbnail Best-Frame Selector (multimodal Gemini vision scoring over candidate timeline frames)
app.post('/api/ai/select-best-frame', async (req, res) => {
  try {
    const { title, hook, description, frames } = req.body as {
      title?: string;
      hook?: string;
      description?: string;
      frames?: Array<{
        id: string;
        timeSec: number;
        captionText?: string;
        dataUrl?: string;
        imageUrl?: string;
      }>;
    };

    if (!Array.isArray(frames) || frames.length === 0) {
      res.status(400).json({ error: 'Provide at least one candidate frame from the video timeline.' });
      return;
    }

    const validFrames: Array<{
      id: string;
      timeSec: number;
      captionText: string;
      mimeType: string;
      base64: string;
    }> = [];

    for (const f of frames.slice(0, 8)) {
      const id = String(f.id || `frame_${validFrames.length}`).slice(0, 48);
      const timeSec = Math.max(0, Number(f.timeSec) || 0);
      const captionText = String(f.captionText || '').slice(0, 140);

      if (typeof f.dataUrl === 'string') {
        const match = f.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
        if (match) {
          validFrames.push({
            id,
            timeSec,
            captionText,
            mimeType: match[1].toLowerCase(),
            base64: match[2],
          });
          continue;
        }
      }

      if (typeof f.imageUrl === 'string') {
        const safeUrl = isAllowedThumbnailUrl(f.imageUrl);
        if (safeUrl) {
          try {
            const upstream = await fetch(safeUrl, { signal: AbortSignal.timeout(5000) });
            if (upstream.ok) {
              const ct = (upstream.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
              if (ct.startsWith('image/')) {
                const buf = Buffer.from(await upstream.arrayBuffer());
                if (buf.length > 1024 && buf.length <= 4 * 1024 * 1024) {
                  validFrames.push({
                    id,
                    timeSec,
                    captionText,
                    mimeType: ct,
                    base64: buf.toString('base64'),
                  });
                }
              }
            }
          } catch {
            // skip unreachable external candidate frame
          }
        }
      }
    }

    if (validFrames.length === 0) {
      res.status(400).json({ error: 'No readable candidate frame images were supplied.' });
      return;
    }

    const inputBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [
      {
        type: 'text',
        text: `Analyze these ${validFrames.length} candidate frames extracted from the video "${String(title || '').slice(0, 120)}". Hook: "${String(hook || '').slice(0, 180)}". Summary: "${String(description || '').slice(0, 320)}". Score every single frame from 0 to 100 on thumbnail engagement potential (subject clarity, facial expression or focal point strength, lighting/contrast, motion sharpness, curiosity, and clean space for headline text). Pick the bestFrameId, return ranked scores for all frames, and craft a punchy 2-4 word headline, 2-3 word kicker badge, short 4-8 word subtext, recommended template from ["split_impact", "split_right", "editorial_dark", "bold_center", "spotlight_left", "spotlight_right", "top_banner", "bottom_banner", "framed_card", "split_vertical", "magazine_cover", "side_stripe", "corner_badge", "cinema_bars"], and a high-contrast hex accentColor.`,
      },
    ];

    validFrames.forEach((frame, idx) => {
      inputBlocks.push({
        type: 'text',
        text: `Frame ${idx + 1} | id="${frame.id}" | timestamp=${frame.timeSec.toFixed(1)}s${frame.captionText ? ` | caption="${frame.captionText}"` : ''}`,
      });
      inputBlocks.push({
        type: 'image',
        mime_type: frame.mimeType,
        data: frame.base64,
      });
    });

    const interaction = await createTextInteraction({
      system_instruction:
        'You are a top-performing short-form and YouTube thumbnail art director. Evaluate every candidate frame visually and select the single most clickable, engaging, clear frame. Return strictly valid JSON.',
      input: inputBlocks,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            bestFrameId: { type: 'string' },
            ranked: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  score: { type: 'number' },
                  reason: { type: 'string' },
                },
                required: ['id', 'score', 'reason'],
              },
            },
            headline: { type: 'string' },
            kicker: { type: 'string' },
            subtext: { type: 'string' },
            template: {
              type: 'string',
              enum: [
                'split_impact',
                'split_right',
                'editorial_dark',
                'bold_center',
                'spotlight_left',
                'spotlight_right',
                'top_banner',
                'bottom_banner',
                'framed_card',
                'split_vertical',
                'magazine_cover',
                'side_stripe',
                'corner_badge',
                'cinema_bars',
              ],
            },
            accentColor: { type: 'string' },
          },
          required: ['bestFrameId', 'ranked', 'headline', 'kicker', 'subtext', 'template', 'accentColor'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      bestFrameId?: string;
      ranked?: Array<{ id: string; score: number; reason: string }>;
      headline?: string;
      kicker?: string;
      subtext?: string;
      template?: string;
      accentColor?: string;
    };

    const allowedIds = new Set(validFrames.map((f) => f.id));
    const rankedClean = (Array.isArray(parsed.ranked) ? parsed.ranked : [])
      .filter((r) => r && allowedIds.has(r.id))
      .map((r) => ({
        id: r.id,
        score: Math.max(0, Math.min(100, Math.round(Number(r.score) || 0))),
        reason: String(r.reason || '').slice(0, 140),
      }))
      .sort((a, b) => b.score - a.score);

    const bestFrameId =
      parsed.bestFrameId && allowedIds.has(parsed.bestFrameId)
        ? parsed.bestFrameId
        : rankedClean[0]?.id || validFrames[0].id;

    const allowedTemplates = new Set([
      'split_impact',
      'split_right',
      'editorial_dark',
      'bold_center',
      'spotlight_left',
      'spotlight_right',
      'top_banner',
      'bottom_banner',
      'framed_card',
      'split_vertical',
      'magazine_cover',
      'side_stripe',
      'corner_badge',
      'cinema_bars',
    ]);

    res.json({
      bestFrameId,
      ranked: rankedClean,
      creative: {
        headline: String(parsed.headline || title || 'WATCH THIS').trim().slice(0, 48).toUpperCase(),
        kicker: String(parsed.kicker || 'BEST MOMENT').trim().slice(0, 26).toUpperCase(),
        subtext: String(parsed.subtext || '').trim().slice(0, 90),
        template:
          parsed.template && allowedTemplates.has(parsed.template)
            ? parsed.template
            : 'split_impact',
        accentColor: /^#[0-9a-fA-F]{6}$/.test(String(parsed.accentColor || ''))
          ? String(parsed.accentColor)
          : '#2563EB',
      },
    });
  } catch (error) {
    console.error('Best frame selection error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('AI frame selection failed', error),
    });
  }
});

const HOOK_STYLE_GUIDES: Record<string, string> = {
  mix: 'Provide a diverse mix covering curiosity gap, contrarian truth, story opener, direct value, and specific outcome.',
  curiosity: 'Focus on curiosity-gap openers that open a compelling mental loop without clickbait or exaggeration.',
  contrarian: 'Focus on bold, counter-intuitive claims that challenge common advice and stop scrolling immediately.',
  story: 'Focus on vivid mini-story openers that drop viewers straight into a relatable turning point or mistake.',
  value: 'Focus on crisp, tangible promise openers highlighting a specific takeaway, number, or shortcut.',
};

// High-retention opening hook generator for the selected reel
app.post('/api/ai/generate-hooks', async (req, res) => {
  try {
    const { title, currentHook, description, transcript, platforms, style } = req.body as {
      title?: string;
      currentHook?: string;
      description?: string;
      transcript?: string;
      platforms?: string[];
      style?: string;
    };

    const safeTitle = typeof title === 'string' ? title.trim().slice(0, 140) : '';
    const safeHook = typeof currentHook === 'string' ? currentHook.trim().slice(0, 240) : '';
    const safeDesc = typeof description === 'string' ? description.trim().slice(0, 600) : '';
    const safeTranscript = typeof transcript === 'string' ? transcript.trim().slice(0, 2400) : '';

    if (!safeTitle && !safeHook && !safeDesc && !safeTranscript) {
      res.status(400).json({ error: 'Add a reel title or caption text before generating hooks.' });
      return;
    }

    const safePlatforms = Array.isArray(platforms)
      ? platforms.map((p) => String(p).slice(0, 20)).slice(0, 7).join(', ')
      : 'Instagram Reels, YouTube Shorts, TikTok';
    const styleKey = typeof style === 'string' && style in HOOK_STYLE_GUIDES ? style : 'mix';

    const interaction = await createTextInteraction({
      system_instruction: `You are a short-form video retention strategist. Generate 5 distinct opening hook lines (first 3 seconds) for the provided reel.
Style direction: ${HOOK_STYLE_GUIDES[styleKey]}
Rules:
- Each hook text must be crisp, spoken-natural, and 5 to 12 words long (max 110 characters).
- No emojis, no hashtags, no quotes around the hook, no spammy clickbait.
- Choose 1 single memorable word from each hook as emphasisWord for caption highlighting.
- Keep angle short (1-2 words, e.g. "Curiosity", "Contrarian", "Story", "Value", "Proof").
- Keep reason to 1 short sentence explaining why it holds viewer attention in the first 3 seconds.`,
      input: [
        `Target platforms: ${safePlatforms}`,
        safeTitle ? `Reel title: ${safeTitle}` : '',
        safeHook ? `Current hook: ${safeHook}` : '',
        safeDesc ? `Summary: ${safeDesc}` : '',
        safeTranscript ? `Transcript/captions excerpt:\n${safeTranscript}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            hooks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  angle: { type: 'string' },
                  emphasisWord: { type: 'string' },
                  reason: { type: 'string' },
                },
                required: ['text', 'angle', 'emphasisWord', 'reason'],
              },
            },
          },
          required: ['hooks'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{"hooks":[]}';
    const parsed = JSON.parse(rawText) as {
      hooks?: Array<{ text?: string; angle?: string; emphasisWord?: string; reason?: string }>;
    };
    const hooks = Array.isArray(parsed.hooks)
      ? parsed.hooks
          .map((item) => ({
            text: String(item.text || '').trim().slice(0, 140),
            angle: String(item.angle || 'Hook').trim().slice(0, 28),
            emphasisWord: String(item.emphasisWord || '').trim().slice(0, 32),
            reason: String(item.reason || '').trim().slice(0, 160),
          }))
          .filter((item) => item.text.length > 0)
          .slice(0, 5)
      : [];

    if (hooks.length === 0) {
      res.status(502).json({ error: 'No hook options were returned. Please try again.' });
      return;
    }

    res.json({ hooks });
  } catch (error) {
    console.error('Generate hooks error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('Could not generate hook options', error),
    });
  }
});

// AI Social Copy & Hashtags Generator (platform-aware post caption, titles, hashtags, timing tip)
const COPY_TONE_GUIDES: Record<string, string> = {
  punchy: 'Short, energetic, scroll-stopping, direct CTA.',
  educational: 'Clear, helpful, value-forward breakdown with save/share CTA.',
  story: 'Personal, relatable, narrative-driven with a warm conversation prompt.',
  bold: 'Confident, opinionated, contrarian take that sparks comments.',
};

app.post('/api/ai/social-copy', async (req, res) => {
  try {
    const body = req.body as {
      title?: string;
      hook?: string;
      description?: string;
      transcript?: string;
      platforms?: string[];
      tone?: string;
    };

    const title = String(body.title || '').trim().slice(0, 140);
    const hook = String(body.hook || '').trim().slice(0, 240);
    const description = String(body.description || '').trim().slice(0, 600);
    const transcript = String(body.transcript || '').trim().slice(0, 2400);
    const platforms = Array.isArray(body.platforms)
      ? body.platforms.map((p) => String(p).trim().slice(0, 32)).filter(Boolean).slice(0, 7)
      : ['instagram', 'youtube'];
    const toneKey = String(body.tone || 'punchy').toLowerCase();
    const toneGuide = COPY_TONE_GUIDES[toneKey] || COPY_TONE_GUIDES.punchy;

    if (!title && !hook && !description && !transcript) {
      res.status(400).json({ error: 'Add a reel title, hook, or captions before writing post copy.' });
      return;
    }

    const prompt = [
      'Write ready-to-publish short-form video social copy for this reel.',
      `Target platforms: ${platforms.join(', ')}`,
      `Tone: ${toneKey} — ${toneGuide}`,
      title ? `Current title: ${title}` : '',
      hook ? `Opening hook: ${hook}` : '',
      description ? `Existing draft caption: ${description}` : '',
      transcript ? `Spoken captions excerpt: ${transcript}` : '',
      'Return:',
      '- postCaption: 2-4 crisp, natural sentences with a clear CTA (no hashtags inside postCaption).',
      '- hashtags: 6 to 8 lowercase niche hashtags starting with #.',
      '- titleOptions: 3 clickable, concise titles under 65 characters each.',
      '- bestTimeTip: 1 short practical sentence about posting timing or format.',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await createTextInteraction({
      system_instruction:
        'You are an experienced short-form social media strategist. Return strictly valid JSON with concrete, natural copy. No fluff or placeholders.',
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            postCaption: { type: 'string' },
            hashtags: {
              type: 'array',
              items: { type: 'string' },
            },
            titleOptions: {
              type: 'array',
              items: { type: 'string' },
            },
            bestTimeTip: { type: 'string' },
          },
          required: ['postCaption', 'hashtags', 'titleOptions', 'bestTimeTip'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text || '{}') as {
      postCaption?: string;
      hashtags?: string[];
      titleOptions?: string[];
      bestTimeTip?: string;
    };

    const postCaption = String(parsed.postCaption || '').trim().slice(0, 900);
    const hashtags = Array.isArray(parsed.hashtags)
      ? parsed.hashtags
          .map((tag) => {
            const clean = String(tag || '').trim().replace(/\s+/g, '').replace(/[^a-zA-Z0-9_#]/g, '').toLowerCase();
            if (!clean) return '';
            return clean.startsWith('#') ? clean : `#${clean}`;
          })
          .filter((t) => t.length > 1)
          .slice(0, 8)
      : [];
    const titleOptions = Array.isArray(parsed.titleOptions)
      ? parsed.titleOptions.map((t) => String(t || '').trim().slice(0, 100)).filter(Boolean).slice(0, 3)
      : [];
    const bestTimeTip = String(parsed.bestTimeTip || '').trim().slice(0, 220);

    if (!postCaption) {
      res.status(502).json({ error: 'The AI returned empty post copy. Please try again.' });
      return;
    }

    res.json({ postCaption, hashtags, titleOptions, bestTimeTip });
  } catch (error) {
    console.error('Social copy error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('Could not generate social copy', error),
    });
  }
});

// AI Reel Retention & Virality Review (scores + actionable one-click fixes)
app.post('/api/ai/review-reel', async (req, res) => {
  try {
    const body = req.body as {
      title?: string;
      hook?: string;
      description?: string;
      durationSec?: number;
      platforms?: string[];
      captions?: Array<{ text?: string; startSec?: number; endSec?: number }>;
    };

    const title = String(body.title || '').trim().slice(0, 140);
    const hook = String(body.hook || '').trim().slice(0, 240);
    const description = String(body.description || '').trim().slice(0, 600);
    const durationSec = Math.max(1, Math.min(300, Math.round(Number(body.durationSec || 30))));
    const platforms = Array.isArray(body.platforms)
      ? body.platforms.map((p) => String(p).trim().slice(0, 32)).filter(Boolean).slice(0, 7)
      : ['instagram', 'youtube'];
    const captionLines = Array.isArray(body.captions)
      ? body.captions
          .slice(0, 40)
          .map((c) => `${Number(c.startSec || 0).toFixed(1)}s-${Number(c.endSec || 0).toFixed(1)}s: ${String(c.text || '').trim()}`)
          .filter((line) => line.length > 6)
          .join('\n')
      : '';

    if (!title && !hook && !description && !captionLines) {
      res.status(400).json({ error: 'Add a title, hook, or captions before running a retention review.' });
      return;
    }

    const prompt = [
      'Audit this short-form reel for viewer retention, hook strength, pacing, clarity, and CTA.',
      `Duration: ${durationSec} seconds`,
      `Platforms: ${platforms.join(', ')}`,
      title ? `Title: ${title}` : 'Title: (empty)',
      hook ? `Opening hook: ${hook}` : 'Opening hook: (empty)',
      description ? `Post caption: ${description}` : 'Post caption: (empty)',
      captionLines ? `Timed captions:\n${captionLines}` : 'Timed captions: (none)',
      'Score each category honestly from 0 to 100 (avoid inflating weak hooks).',
      'For each improvement, optionally set applyField to "hook", "title", or "description" with a ready-to-use suggestedText, or "" if it is an editing/pacing note.',
    ].join('\n');

    const interaction = await createTextInteraction({
      system_instruction:
        'You are a sharp short-form retention coach. Give concise, specific, honest feedback based strictly on the provided reel content. Return valid JSON only.',
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            overallScore: { type: 'integer' },
            hookScore: { type: 'integer' },
            pacingScore: { type: 'integer' },
            clarityScore: { type: 'integer' },
            ctaScore: { type: 'integer' },
            summary: { type: 'string' },
            strengths: { type: 'array', items: { type: 'string' } },
            improvements: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  issue: { type: 'string' },
                  fix: { type: 'string' },
                  applyField: { type: 'string' },
                  suggestedText: { type: 'string' },
                },
                required: ['issue', 'fix', 'applyField', 'suggestedText'],
              },
            },
          },
          required: [
            'overallScore',
            'hookScore',
            'pacingScore',
            'clarityScore',
            'ctaScore',
            'summary',
            'strengths',
            'improvements',
          ],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text || '{}') as {
      overallScore?: number;
      hookScore?: number;
      pacingScore?: number;
      clarityScore?: number;
      ctaScore?: number;
      summary?: string;
      strengths?: string[];
      improvements?: Array<{
        issue?: string;
        fix?: string;
        applyField?: string;
        suggestedText?: string;
      }>;
    };

    const clampScore = (v: unknown) => Math.max(0, Math.min(100, Math.round(Number(v || 0))));
    const allowedFields = new Set(['hook', 'title', 'description']);

    res.json({
      overallScore: clampScore(parsed.overallScore),
      hookScore: clampScore(parsed.hookScore),
      pacingScore: clampScore(parsed.pacingScore),
      clarityScore: clampScore(parsed.clarityScore),
      ctaScore: clampScore(parsed.ctaScore),
      summary: String(parsed.summary || '').trim().slice(0, 360),
      strengths: Array.isArray(parsed.strengths)
        ? parsed.strengths.map((s) => String(s || '').trim().slice(0, 180)).filter(Boolean).slice(0, 3)
        : [],
      improvements: Array.isArray(parsed.improvements)
        ? parsed.improvements
            .slice(0, 4)
            .map((item) => {
              const rawField = String(item.applyField || '').trim().toLowerCase();
              const applyField = allowedFields.has(rawField) ? rawField : '';
              return {
                issue: String(item.issue || '').trim().slice(0, 180),
                fix: String(item.fix || '').trim().slice(0, 260),
                applyField,
                suggestedText: applyField ? String(item.suggestedText || '').trim().slice(0, 600) : '',
              };
            })
            .filter((item) => item.issue && item.fix)
        : [],
    });
  } catch (error) {
    console.error('Review reel error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('Could not review this reel', error),
    });
  }
});

// AI Analytics Insights & Next Reel Ideas
app.post('/api/ai/analytics-insights', async (req, res) => {
  try {
    const body = req.body as {
      platformFilter?: string;
      reels?: Array<{
        title?: string;
        hook?: string;
        durationSec?: number;
        platforms?: string[];
        views?: number;
        likes?: number;
        comments?: number;
        shares?: number;
        watchRate?: number;
      }>;
    };

    const reelsList = Array.isArray(body.reels) ? body.reels.slice(0, 30) : [];
    if (reelsList.length === 0) {
      res.status(400).json({ error: 'Publish at least one reel to generate performance insights.' });
      return;
    }

    const digest = reelsList
      .map((r, i) => {
        const title = String(r.title || 'Untitled').slice(0, 90);
        const hook = String(r.hook || '').slice(0, 120);
        const plats = Array.isArray(r.platforms) ? r.platforms.join('/') : '';
        return `${i + 1}. "${title}" | hook="${hook}" | ${Math.round(Number(r.durationSec || 0))}s | ${plats} | views=${Math.round(Number(r.views || 0))} | likes=${Math.round(Number(r.likes || 0))} | comments=${Math.round(Number(r.comments || 0))} | shares=${Math.round(Number(r.shares || 0))} | watchRate=${Math.round(Number(r.watchRate || 0))}%`;
      })
      .join('\n');

    const prompt = [
      `Analyze these published short-form reels (filter: ${String(body.platformFilter || 'all')}):`,
      digest,
      'Give grounded, specific takeaways referencing the actual titles/metrics above, then propose 3 concrete next reel ideas inspired by the top performers.',
    ].join('\n\n');

    const interaction = await createTextInteraction({
      system_instruction:
        'You are a data-driven short-form video growth analyst. Be concrete, cite real patterns from the supplied metrics, and return strictly valid JSON.',
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            topPatterns: { type: 'array', items: { type: 'string' } },
            dropOffDiagnosis: { type: 'string' },
            nextReelIdeas: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  hook: { type: 'string' },
                  format: { type: 'string' },
                  whyItFits: { type: 'string' },
                },
                required: ['title', 'hook', 'format', 'whyItFits'],
              },
            },
          },
          required: ['headline', 'topPatterns', 'dropOffDiagnosis', 'nextReelIdeas'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text || '{}') as {
      headline?: string;
      topPatterns?: string[];
      dropOffDiagnosis?: string;
      nextReelIdeas?: Array<{
        title?: string;
        hook?: string;
        format?: string;
        whyItFits?: string;
      }>;
    };

    res.json({
      headline: String(parsed.headline || '').trim().slice(0, 220),
      topPatterns: Array.isArray(parsed.topPatterns)
        ? parsed.topPatterns.map((p) => String(p || '').trim().slice(0, 220)).filter(Boolean).slice(0, 3)
        : [],
      dropOffDiagnosis: String(parsed.dropOffDiagnosis || '').trim().slice(0, 340),
      nextReelIdeas: Array.isArray(parsed.nextReelIdeas)
        ? parsed.nextReelIdeas
            .slice(0, 3)
            .map((idea) => ({
              title: String(idea.title || '').trim().slice(0, 120),
              hook: String(idea.hook || '').trim().slice(0, 180),
              format: String(idea.format || '').trim().slice(0, 60),
              whyItFits: String(idea.whyItFits || '').trim().slice(0, 220),
            }))
            .filter((idea) => idea.title && idea.hook)
        : [],
    });
  } catch (error) {
    console.error('Analytics insights error:', getErrorMessage(error));
    res.status(getHttpStatus(error)).json({
      error: formatClientError('Could not analyze reel performance', error),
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
    let durationSec = 0;
    let description = '';
    let transcript = '';
    let transcriptSource: 'captions' | 'description' | 'url_context' | 'none' = 'none';
    let captionLanguage = '';
    let warning = '';

    // 1. Official public oEmbed metadata (title, channel, thumbnail)
    try {
      const oembedRes = await fetchWithTimeout(oembedUrl, {
        headers: { 'User-Agent': 'ReelCreator/1.0' },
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
              durationSec = Math.min(14400, Math.max(5, Math.round(parsedLen)));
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

    // 4. Fallback: Gemini URL context to summarize public page content (plain text, no markdown)
    if (!transcript && process.env.GEMINI_API_KEY) {
      try {
        const ctxInteraction = await createTextInteraction({
          system_instruction:
            'Extract only verifiable public details (topic, key points, chapters, and video duration in seconds if stated) from the provided YouTube video URL. Do not invent dialogue or fake quotes. Output clean plain sentences only with NO markdown formatting, NO asterisks, NO hashtags, and NO bullet symbols. If you know the exact duration, mention it as "Duration: N seconds." on its own final line.',
          input: `Inspect this public YouTube video URL and summarize its real public details: ${canonicalUrl}`,
          tools: [{ type: 'url_context' }],
        });
        const rawCtx = ctxInteraction.output_text?.trim() || '';
        if (rawCtx.length >= 40) {
          // Extract stated duration if watch page didn't expose lengthSeconds
          if (!durationSec) {
            const durMatch = rawCtx.match(/\b(\d{1,5})\s*seconds?\b/i);
            const minSecMatch = rawCtx.match(/\b(\d{1,3}):([0-5]\d)\b/);
            if (durMatch) {
              const sec = Number(durMatch[1]);
              if (Number.isFinite(sec) && sec >= 5 && sec <= 14400) {
                durationSec = Math.round(sec);
              }
            } else if (minSecMatch) {
              const total = Number(minSecMatch[1]) * 60 + Number(minSecMatch[2]);
              if (Number.isFinite(total) && total >= 5 && total <= 14400) {
                durationSec = total;
              }
            }
          }
          const cleanedCtx = rawCtx
            .replace(/\s*Duration:\s*\d+\s*seconds?\.?\s*/gi, ' ')
            .replace(/^#+\s*/gm, '')
            .replace(/\*\*([^*]+)\*\*/g, '$1')
            .replace(/\*([^*]+)\*/g, '$1')
            .replace(/^\s*[-*•]\s+/gm, '')
            .replace(/\n{2,}/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (cleanedCtx.length >= 30) {
            transcript = cleanedCtx.slice(0, 14000);
            transcriptSource = 'url_context';
            warning =
              'No caption track was exposed directly, so notes were pulled from the public YouTube page. Review or expand the text before generating reels.';
          }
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
      durationSec: durationSec || 30,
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

async function detectMeanVolumeDb(
  filePath: string,
  startSec = 0,
  durationSec = 15
): Promise<number | null> {
  const safeStart = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  const safeDur = Math.max(1, Math.min(30, Number.isFinite(durationSec) ? durationSec : 15));
  const args = ['-hide_banner'];
  if (safeStart > 0) {
    args.push('-ss', safeStart.toFixed(3));
  }
  args.push('-i', filePath, '-vn', '-t', safeDur.toFixed(2), '-af', 'volumedetect', '-f', 'null', '-');
  return new Promise((resolve) => {
    execFile(
      'ffmpeg',
      args,
      { timeout: 12000, maxBuffer: 4 * 1024 * 1024 },
      (_err, _stdout, stderr) => {
        const m = String(stderr || '').match(/mean_volume:\s*(-?\d+(?:\.\d+)?|-inf)\s*dB/i);
        if (!m) return resolve(null);
        if (m[1].toLowerCase() === '-inf') return resolve(-999);
        const val = Number(m[1]);
        resolve(Number.isFinite(val) ? val : null);
      }
    );
  });
}

async function measureDecodedDurationSec(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    execFile(
      'ffmpeg',
      ['-hide_banner', '-i', filePath, '-c', 'copy', '-f', 'null', '-'],
      { timeout: 10000, maxBuffer: 4 * 1024 * 1024 },
      (_err, _stdout, stderr) => {
        const matches = [...String(stderr || '').matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
        if (matches.length === 0) return resolve(0);
        const last = matches[matches.length - 1];
        const sec = Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
        resolve(Number.isFinite(sec) && sec > 0 ? sec : 0);
      }
    );
  });
}

// Distinct royalty-free stereo grooves matched to the Studio background music library track IDs.
function buildAmbientMusicSpec(
  durationSec: number,
  trackId = 'lofi_chill'
): { lavfiInput: string; audioFilter: string } {
  const musicDur = Math.max(1, Math.min(120, durationSec > 0 ? durationSec : 30));
  const fadeOutStart = Math.max(0, musicDur - 1.4).toFixed(2);
  let leftExpr: string;
  let rightExpr: string;
  let lowpassHz = 3200;
  let baseGain = 1.35;

  switch (trackId) {
    case 'upbeat_pop': {
      const pulse = '(0.6+0.4*abs(sin(2*PI*0.983*t)))';
      leftExpr = `${pulse}*(0.11*sin(2*PI*261.63*t)+0.09*sin(2*PI*329.63*t)+0.08*sin(2*PI*392*t)+0.055*sin(2*PI*523.25*t)*abs(sin(2*PI*1.966*t)))+0.08*sin(2*PI*130.81*t)*abs(sin(2*PI*1.966*t))`;
      rightExpr = `${pulse}*(0.11*sin(2*PI*262.1*t)+0.09*sin(2*PI*329.63*t)+0.08*sin(2*PI*392.4*t)+0.055*sin(2*PI*659.25*t)*abs(cos(2*PI*1.966*t)))+0.08*sin(2*PI*130.81*t)*abs(sin(2*PI*1.966*t))`;
      lowpassHz = 4200;
      baseGain = 1.28;
      break;
    }
    case 'trap_pulse': {
      const subWave = 'abs(sin(2*PI*0.55*t))';
      const subPulse = `(0.35+0.65*${subWave}*${subWave}*${subWave})`;
      const hatWave = 'abs(sin(2*PI*4.4*t))';
      const hatWave2 = `(${hatWave}*${hatWave})`;
      const hatWave4 = `(${hatWave2}*${hatWave2})`;
      const hat = `0.03*sin(2*PI*3520*t)*${hatWave4}*${hatWave4}`;
      leftExpr = `0.16*sin(2*PI*55*t)*${subPulse}+0.07*sin(2*PI*220*t)+0.055*sin(2*PI*440*t)*abs(sin(2*PI*1.1*t))+${hat}`;
      rightExpr = `0.16*sin(2*PI*55*t)*${subPulse}+0.07*sin(2*PI*261.63*t)+0.055*sin(2*PI*523.25*t)*abs(cos(2*PI*1.1*t))+${hat}`;
      lowpassHz = 3600;
      baseGain = 1.3;
      break;
    }
    case 'ambient_focus': {
      const swell = '(0.68+0.32*sin(2*PI*0.18*t))';
      const shimmerL = 'sin(2*PI*0.25*t)';
      const shimmerR = 'cos(2*PI*0.25*t)';
      leftExpr = `${swell}*(0.1*sin(2*PI*174.61*t)+0.085*sin(2*PI*220*t)+0.07*sin(2*PI*261.63*t)+0.055*sin(2*PI*329.63*t))+0.04*sin(2*PI*523.25*t)*${shimmerL}*${shimmerL}`;
      rightExpr = `${swell}*(0.1*sin(2*PI*175.0*t)+0.085*sin(2*PI*220.4*t)+0.07*sin(2*PI*262.0*t)+0.055*sin(2*PI*392*t))+0.04*sin(2*PI*659.25*t)*${shimmerR}*${shimmerR}`;
      lowpassHz = 2600;
      baseGain = 1.4;
      break;
    }
    case 'corporate_tech': {
      const arp = '(0.55+0.45*abs(sin(2*PI*1.833*t)))';
      leftExpr = `${arp}*(0.095*sin(2*PI*293.66*t)+0.075*sin(2*PI*440*t)+0.06*sin(2*PI*587.33*t))+0.08*sin(2*PI*146.83*t)*(0.7+0.3*sin(2*PI*0.916*t))`;
      rightExpr = `${arp}*(0.095*sin(2*PI*329.63*t)+0.075*sin(2*PI*493.88*t)+0.06*sin(2*PI*659.25*t))+0.08*sin(2*PI*146.83*t)*(0.7+0.3*cos(2*PI*0.916*t))`;
      lowpassHz = 3800;
      baseGain = 1.3;
      break;
    }
    case 'acoustic_glow': {
      const strumWave = 'sin(2*PI*0.8*t)';
      const strum = `(0.58+0.42*${strumWave}*${strumWave})`;
      leftExpr = `${strum}*(0.11*sin(2*PI*196*t)+0.085*sin(2*PI*246.94*t)+0.075*sin(2*PI*293.66*t)+0.05*sin(2*PI*392*t))+0.055*sin(2*PI*98*t)`;
      rightExpr = `${strum}*(0.11*sin(2*PI*196.4*t)+0.085*sin(2*PI*247.3*t)+0.075*sin(2*PI*294.0*t)+0.05*sin(2*PI*392.4*t))+0.055*sin(2*PI*98*t)`;
      lowpassHz = 3000;
      baseGain = 1.38;
      break;
    }
    case 'synthwave_night': {
      const drive = '(0.48+0.52*abs(sin(2*PI*1.8*t)))';
      leftExpr = `${drive}*(0.13*sin(2*PI*110*t)+0.07*sin(2*PI*220*t))+0.075*sin(2*PI*261.63*t)+0.065*sin(2*PI*329.63*t)+0.045*sin(2*PI*440*t)`;
      rightExpr = `${drive}*(0.13*sin(2*PI*110.3*t)+0.07*sin(2*PI*220.4*t))+0.075*sin(2*PI*262.1*t)+0.065*sin(2*PI*330.0*t)+0.045*sin(2*PI*440.5*t)`;
      lowpassHz = 3400;
      baseGain = 1.25;
      break;
    }
    case 'cinematic_rise': {
      const tension = '(0.55+0.45*sin(2*PI*0.75*t)*sin(2*PI*0.75*t))';
      leftExpr = `${tension}*(0.14*sin(2*PI*73.42*t)+0.095*sin(2*PI*146.83*t)+0.07*sin(2*PI*220*t)+0.05*sin(2*PI*293.66*t))`;
      rightExpr = `${tension}*(0.14*sin(2*PI*73.6*t)+0.095*sin(2*PI*147.2*t)+0.07*sin(2*PI*220.4*t)+0.05*sin(2*PI*329.63*t))`;
      lowpassHz = 2800;
      baseGain = 1.42;
      break;
    }
    case 'lofi_chill':
    default: {
      const pulse = '(0.72+0.28*sin(2*PI*2*t)*sin(2*PI*2*t))';
      const chimeL = '(0.045*sin(2*PI*554.37*t)*sin(PI*t)*sin(PI*t)+0.03*sin(2*PI*830.61*t)*sin(2*PI*0.5*t)*sin(2*PI*0.5*t))';
      const chimeR = '(0.045*sin(2*PI*493.88*t)*cos(PI*t)*cos(PI*t)+0.03*sin(2*PI*880*t)*cos(2*PI*0.5*t)*cos(2*PI*0.5*t))';
      leftExpr = `${pulse}*(0.11*sin(2*PI*220*t)+0.09*sin(2*PI*277.18*t)+0.08*sin(2*PI*329.63*t)+0.07*sin(2*PI*415.30*t)+0.05*sin(2*PI*659.25*t))+0.06*sin(2*PI*110*t)*(0.75+0.25*sin(2*PI*0.5*t))+${chimeL}`;
      rightExpr = `${pulse}*(0.11*sin(2*PI*220.4*t)+0.09*sin(2*PI*277.18*t)+0.08*sin(2*PI*330.0*t)+0.07*sin(2*PI*415.80*t)+0.05*sin(2*PI*659.25*t))+0.06*sin(2*PI*110*t)*(0.75+0.25*cos(2*PI*0.5*t))+${chimeR}`;
      break;
    }
  }

  const loopDur = Math.min(4, musicDur);
  const loopSamples = Math.round(loopDur * 48000);
  const useLoop = musicDur > loopDur + 0.05;
  const audibleGain = (baseGain * 1.95).toFixed(2);
  return {
    lavfiInput: `aevalsrc=${leftExpr}|${rightExpr}:s=48000:d=${loopDur.toFixed(2)}`,
    audioFilter: `${useLoop ? `aloop=loop=-1:size=${loopSamples},atrim=0:${musicDur.toFixed(2)},asetpts=N/SR/TB,` : ''}lowpass=f=${lowpassHz},acompressor=threshold=-16dB:ratio=3:attack=15:release=220,volume=${audibleGain},alimiter=limit=0.92:level=false,afade=t=in:st=0:d=0.45,afade=t=out:st=${fadeOutStart}:d=1.4`,
  };
}

// --- Staged HTTP Downloads (reliable Content-Disposition: attachment saves across browsers & iframes) ---
const STAGED_DOWNLOADS_DIR = path.join(os.tmpdir(), 'cadence-downloads');
const STAGED_DOWNLOAD_TTL_MS = 10 * 60 * 1000;
const MAX_STAGED_DOWNLOADS = 40;
const UUID_TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_DOWNLOAD_MIMES = new Map<string, string>([
  ['video/mp4', '.mp4'],
  ['video/webm', '.webm'],
  ['video/quicktime', '.mov'],
  ['video/x-matroska', '.mkv'],
  ['video/x-msvideo', '.avi'],
  ['audio/wav', '.wav'],
  ['audio/x-wav', '.wav'],
  ['audio/mpeg', '.mp3'],
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['text/plain', '.txt'],
  ['text/plain; charset=utf-8', '.srt'],
  ['application/octet-stream', '.bin'],
]);

type ExportVideoFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi';

interface FormatEncodingConfig {
  format: ExportVideoFormat;
  ext: ExportVideoFormat;
  mime: string;
  videoArgs: string[];
  audioArgs: string[];
  extraArgs: string[];
}

function normalizeExportFormat(raw: unknown): ExportVideoFormat {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (cleaned === 'webm' || cleaned === 'mov' || cleaned === 'mkv' || cleaned === 'avi') {
    return cleaned;
  }
  return 'mp4';
}

function getFormatEncodingConfig(
  fmt: ExportVideoFormat,
  mode: 'fast' | 'quality' = 'quality'
): FormatEncodingConfig {
  const h264Preset = mode === 'fast' ? 'ultrafast' : 'veryfast';
  const h264Crf = mode === 'fast' ? '24' : '22';
  const h264Gop = mode === 'fast' ? ['-g', '50'] : [];

  switch (fmt) {
    case 'webm':
      return {
        format: 'webm',
        ext: 'webm',
        mime: 'video/webm',
        videoArgs: [
          '-threads', '0',
          '-c:v', 'libvpx',
          '-deadline', 'realtime',
          '-cpu-used', mode === 'fast' ? '5' : '4',
          '-b:v', mode === 'fast' ? '1800k' : '2000k',
          '-pix_fmt', 'yuv420p',
        ],
        audioArgs: ['-c:a', 'libopus', '-b:a', '128k', '-ar', '48000', '-ac', '2'],
        extraArgs: ['-avoid_negative_ts', 'make_zero'],
      };
    case 'mov':
      return {
        format: 'mov',
        ext: 'mov',
        mime: 'video/quicktime',
        // Never hardcode -level 3.1 so libx264 auto-selects spec-compliant levels (3.1 for 720p, 4.0+ for 1080p)
        videoArgs: [
          '-threads', '0',
          '-c:v', 'libx264',
          '-profile:v', 'main',
          '-preset', h264Preset,
          '-crf', h264Crf,
          ...h264Gop,
          '-pix_fmt', 'yuv420p',
          '-tag:v', 'avc1',
        ],
        audioArgs: ['-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2'],
        extraArgs: ['-movflags', '+faststart'],
      };
    case 'mkv':
      return {
        format: 'mkv',
        ext: 'mkv',
        mime: 'video/x-matroska',
        videoArgs: [
          '-threads', '0',
          '-c:v', 'libx264',
          '-profile:v', 'main',
          '-preset', h264Preset,
          '-crf', h264Crf,
          ...h264Gop,
          '-pix_fmt', 'yuv420p',
        ],
        audioArgs: ['-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2'],
        extraArgs: ['-avoid_negative_ts', 'make_zero'],
      };
    case 'avi':
      return {
        format: 'avi',
        ext: 'avi',
        mime: 'video/x-msvideo',
        videoArgs: ['-threads', '0', '-c:v', 'mpeg4', '-q:v', '4', '-pix_fmt', 'yuv420p'],
        audioArgs: ['-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '48000', '-ac', '2'],
        extraArgs: ['-avoid_negative_ts', 'make_zero'],
      };
    case 'mp4':
    default:
      return {
        format: 'mp4',
        ext: 'mp4',
        mime: 'video/mp4',
        videoArgs: [
          '-threads', '0',
          '-c:v', 'libx264',
          '-profile:v', 'main',
          '-preset', h264Preset,
          '-crf', h264Crf,
          ...h264Gop,
          '-pix_fmt', 'yuv420p',
          '-tag:v', 'avc1',
        ],
        audioArgs: ['-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2'],
        extraArgs: ['-movflags', '+faststart'],
      };
  }
}

interface StagedDownloadEntry {
  token: string;
  filePath: string;
  filename: string;
  contentType: string;
  size: number;
  createdAt: number;
  expiresAt: number;
}

const stagedDownloads = new Map<string, StagedDownloadEntry>();

function normalizeDownloadMime(raw: unknown): string {
  const cleaned = String(raw || '').trim().toLowerCase();
  const base = cleaned.split(';')[0].trim();
  if (cleaned === 'text/plain; charset=utf-8') return 'text/plain; charset=utf-8';
  if (ALLOWED_DOWNLOAD_MIMES.has(base)) return base;
  return 'application/octet-stream';
}

function sanitizeDownloadFilename(raw: unknown, contentType: string): string {
  const baseFallbackExt = ALLOWED_DOWNLOAD_MIMES.get(contentType) || '.mp4';
  const stripped = String(raw || '')
    .replace(/[\r\n\t/\\:*?"<>|]+/g, '-')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 96);

  if (!stripped) return `reel-creator-download${baseFallbackExt}`;
  if (/\.[a-z0-9]{2,5}$/i.test(stripped)) return stripped;
  return `${stripped}${baseFallbackExt}`;
}

async function removeStagedDownload(token: string): Promise<void> {
  const entry = stagedDownloads.get(token);
  if (!entry) return;
  stagedDownloads.delete(token);
  await fs.rm(entry.filePath, { force: true }).catch(() => {
    // Ignore cleanup errors
  });
}

async function sweepExpiredDownloads(): Promise<void> {
  const now = Date.now();
  const expiredTokens: string[] = [];
  for (const [token, entry] of stagedDownloads.entries()) {
    if (entry.expiresAt <= now) {
      expiredTokens.push(token);
    }
  }
  await Promise.all(expiredTokens.map((token) => removeStagedDownload(token)));
}

const downloadSweepTimer = setInterval(() => {
  void sweepExpiredDownloads();
}, 120_000);
downloadSweepTimer.unref();

async function ensureDownloadCapacity(): Promise<void> {
  await sweepExpiredDownloads();
  await fs.mkdir(STAGED_DOWNLOADS_DIR, { recursive: true });
  if (stagedDownloads.size >= MAX_STAGED_DOWNLOADS) {
    const oldest = Array.from(stagedDownloads.values()).sort((a, b) => a.createdAt - b.createdAt)[0];
    if (oldest) {
      await removeStagedDownload(oldest.token);
    }
  }
}

async function stageExistingFileForDownload(
  sourceFilePath: string,
  rawFilename: unknown,
  rawContentType: unknown
): Promise<StagedDownloadEntry> {
  await ensureDownloadCapacity();
  const contentType = normalizeDownloadMime(rawContentType);
  const filename = sanitizeDownloadFilename(rawFilename, contentType);
  const token = crypto.randomUUID();
  const destPath = path.join(STAGED_DOWNLOADS_DIR, token);
  const now = Date.now();

  try {
    await fs.rename(sourceFilePath, destPath);
  } catch {
    await fs.copyFile(sourceFilePath, destPath);
  }
  const stat = await fs.stat(destPath);
  const entry: StagedDownloadEntry = {
    token,
    filePath: destPath,
    filename,
    contentType,
    size: stat.size,
    createdAt: now,
    expiresAt: now + STAGED_DOWNLOAD_TTL_MS,
  };
  stagedDownloads.set(token, entry);
  return entry;
}

// Transcode MediaRecorder WebM into universally playable H.264 + AAC faststart MP4 for browsers & social media.
// Always guarantees targetDuration (even for headerless Chrome WebMs) and adds stereo ambient music when silent.
function runFfmpeg(args: string[], timeoutMs: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderrTail = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill('SIGKILL');
      reject(new Error(`FFmpeg timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);

    child.stderr.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000);
    });

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(stderrTail.trim().slice(-500) || `FFmpeg exited with code ${code}.`));
      }
    });
  });
}

app.post(
  '/api/video/remux',
  express.raw({
    type: (req) => !String(req.headers['content-type'] || '').toLowerCase().includes('application/json'),
    limit: '45mb',
  }),
  async (req, res) => {
    const rawBody = req.body;
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
      res.status(400).json({ error: 'Missing video data.' });
      return;
    }

    const outFormat = normalizeExportFormat(req.query.format);
    const fmtCfg = getFormatEncodingConfig(outFormat, 'fast');
    const outExt = fmtCfg.ext;
    const outMime = fmtCfg.mime;
    const workDir = path.join(os.tmpdir(), `reel-remux-${crypto.randomUUID()}`);
    const inputPath = path.join(workDir, 'input.video');
    const outputPath = path.join(workDir, `output.${outExt}`);

    const requestedDur = clampVal(req.query.targetDuration, 0, 120, 0);
    const addMusicIfSilent = req.query.addMusicIfSilent === '1' || req.query.addMusicIfSilent === 'true';
    const shouldStage = req.query.stage === '1' || req.query.stage === 'true';

    try {
      await fs.mkdir(workDir, { recursive: true });
      await fs.writeFile(inputPath, rawBody);

      const inInfo = await probeMedia(inputPath);
      const srcDur =
        inInfo.durationSec > 0 ? inInfo.durationSec : await measureDecodedDurationSec(inputPath);
      // Only loop when we have a known short source duration so valid videos never loop unexpectedly
      const shouldExtend = requestedDur > 0 && srcDur > 0 && srcDur + 0.8 < requestedDur;
      const finalDur =
        requestedDur > 0
          ? shouldExtend
            ? requestedDur
            : Math.max(srcDur, requestedDur)
          : srcDur;

      let hasAudibleAudio = inInfo.hasAudio;
      if (inInfo.hasAudio && addMusicIfSilent) {
        const meanDb = await detectMeanVolumeDb(inputPath);
        if (meanDb !== null && meanDb < -48) {
          hasAudibleAudio = false;
        }
      }

      const needsSyntheticMusic = addMusicIfSilent && !hasAudibleAudio;
      const targetDur = Math.max(1, Math.min(120, finalDur > 0 ? finalDur : 30));

      // Fast stream-copy path (<0.5s) when input is already H.264 yuv420p with even dimensions
      let converted = false;
      const canCopyVideo =
        (outFormat === 'mp4' || outFormat === 'mov' || outFormat === 'mkv') &&
        !shouldExtend &&
        !needsSyntheticMusic &&
        inInfo.hasVideo &&
        inInfo.videoCodec === 'h264' &&
        inInfo.pixFmt === 'yuv420p' &&
        inInfo.width > 0 &&
        inInfo.width % 2 === 0 &&
        inInfo.height > 0 &&
        inInfo.height % 2 === 0;

      if (canCopyVideo) {
        const copyArgs: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-fflags', '+genpts', '-i', inputPath];
        if (requestedDur > 0 && srcDur > requestedDur + 0.8) {
          copyArgs.push('-t', targetDur.toFixed(2));
        }
        copyArgs.push('-map', '0:v:0', '-c:v', 'copy');
        if (outFormat === 'mp4' || outFormat === 'mov') {
          copyArgs.push('-tag:v', 'avc1');
        }
        if (inInfo.hasAudio) {
          copyArgs.push('-map', '0:a:0');
          if (inInfo.audioCodec === 'aac') {
            copyArgs.push('-c:a', 'copy');
          } else {
            copyArgs.push(...fmtCfg.audioArgs);
          }
        }
        if (outFormat === 'mp4' || outFormat === 'mov') {
          copyArgs.push('-movflags', '+faststart');
        }
        copyArgs.push(outputPath);

        try {
          await runFfmpeg(copyArgs, 30000);
          const stat = await fs.stat(outputPath);
          if (stat.size > 0) {
            const checkOut = await probeMedia(outputPath);
            if (checkOut.hasVideo && (!inInfo.hasAudio || checkOut.hasAudio)) {
              converted = true;
            }
          }
        } catch {
          converted = false;
        }
      }

      if (!converted) {
        const targetFps = inInfo.fps >= 15 && inInfo.fps <= 30 ? Math.round(inInfo.fps) : 30;
        const musicSpec = buildAmbientMusicSpec(targetDur);
        const buildTranscodeArgs = (audioMode: 'source' | 'music' | 'none'): string[] => {
          const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-fflags', '+genpts'];
          if (shouldExtend) {
            args.push('-stream_loop', '-1');
          }
          args.push('-i', inputPath);

          if (audioMode === 'music') {
            args.push('-f', 'lavfi', '-i', musicSpec.lavfiInput);
          }

          if (shouldExtend || audioMode === 'music' || (requestedDur > 0 && srcDur > requestedDur + 0.8)) {
            args.push('-t', targetDur.toFixed(2));
          }

          // Cap FPS and max dimension so headerless WebMs (1000/1 tbr) and 4K uploads never time out on CPU
          args.push(
            '-vf',
            `setpts=PTS-STARTPTS,fps=${targetFps},scale='min(1920,trunc(iw/2)*2)':'min(1920,trunc(ih/2)*2)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,format=yuv420p`,
            '-vsync',
            'cfr'
          );

          if (audioMode === 'music') {
            args.push('-map', '0:v:0', '-map', '1:a:0', '-af', `${musicSpec.audioFilter},asetpts=N/SR/TB`);
          } else if (audioMode === 'source') {
            args.push(
              '-map',
              '0:v:0',
              '-map',
              '0:a:0',
              '-af',
              'aresample=async=1000:first_pts=0,asetpts=N/SR/TB'
            );
          } else {
            args.push('-map', '0:v:0');
          }

          args.push(...fmtCfg.videoArgs);
          if (audioMode !== 'none') {
            args.push(...fmtCfg.audioArgs);
          }
          args.push(...fmtCfg.extraArgs, outputPath);
          return args;
        };

        const primaryAudioMode: 'source' | 'music' | 'none' = needsSyntheticMusic
          ? 'music'
          : inInfo.hasAudio
            ? 'source'
            : 'none';

        try {
          await runFfmpeg(buildTranscodeArgs(primaryAudioMode), 150000);
        } catch (primaryErr) {
          const msg = getErrorMessage(primaryErr);
          // Retry without the source audio stream if a malformed WebM/MP4 audio track breaks decoding
          if (primaryAudioMode === 'source' && !msg.includes('timed out')) {
            await runFfmpeg(buildTranscodeArgs(addMusicIfSilent ? 'music' : 'none'), 120000);
          } else {
            throw primaryErr;
          }
        }
      }

      const outInfo = await probeMedia(outputPath);
      const outStat = await fs.stat(outputPath);
      if (outStat.size === 0) {
        res.status(500).json({ error: `${outExt.toUpperCase()} conversion produced an empty file.` });
        return;
      }

      if (shouldStage) {
        const rawFn = typeof req.query.filename === 'string' && req.query.filename ? req.query.filename : `reel-creator.${outExt}`;
        const safeFn = rawFn.replace(/\.(mp4|webm|mov|mkv|avi)$/i, '') + `.${outExt}`;
        const staged = await stageExistingFileForDownload(outputPath, safeFn, outMime);
        res.status(200).json({
          token: staged.token,
          downloadUrl: `/api/downloads/${staged.token}`,
          filename: staged.filename,
          contentType: staged.contentType,
          size: staged.size,
          expiresAt: staged.expiresAt,
          durationSec: outInfo.durationSec > 0 ? outInfo.durationSec : finalDur,
          hasAudio: outInfo.hasAudio,
        });
        return;
      }

      const outBuffer = await fs.readFile(outputPath);
      res.setHeader('Content-Type', outMime);
      res.setHeader('Content-Length', String(outBuffer.length));
      if (outInfo.durationSec > 0) {
        res.setHeader('X-Render-Duration', outInfo.durationSec.toFixed(2));
      }
      res.setHeader('X-Render-Has-Audio', outInfo.hasAudio ? 'true' : 'false');
      res.status(200).send(outBuffer);
    } catch (error) {
      const detail = getErrorMessage(error);
      console.error('MP4 remux error:', detail);
      const userMsg = detail.toLowerCase().includes('timed out')
        ? `Converting this video to ${outExt.toUpperCase()} timed out. Try a shorter duration or lower resolution.`
        : `Could not convert video to ${outExt.toUpperCase()}.`;
      res.status(500).json({ error: userMsg });
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {
        // Ignore cleanup errors
      });
    }
  }
);

interface RenderMetaPayload {
  width?: number;
  height?: number;
  startSec?: number;
  durationSec?: number;
  focalX?: number;
  focalY?: number;
  videoScale?: number;
  fitMode?: 'cover' | 'contain_blur';
  format?: ExportVideoFormat;
  audioPreset?: 'off' | 'studio_voice' | 'podcast_warm' | 'crisp_broadcast' | 'noisy_room';
  burnCaptions?: boolean;
  overlayNoDuck?: boolean;
  sourceVolume?: number;
  voiceVolume?: number;
  musicVolume?: number;
  musicTrackId?: string;
  duckingEnabled?: boolean;
  duckLevel?: number;
  sfxCues?: ServerSfxCueInput[];
  sfxVolume?: number;
  hasBackgroundMedia?: boolean;
  backgroundMediaType?: 'image' | 'video';
  captionStyle?: {
    fontFamily?: string;
    fontSize?: number;
    placement?: 'top' | 'center' | 'bottom';
    textColor?: string;
    accentColor?: string;
    preset?: string;
    alignment?: 'left' | 'center' | 'right';
    verticalOffset?: number;
    horizontalOffset?: number;
    maxWidthPct?: number;
    brandWatermark?: string;
    gradientEnabled?: boolean;
    gradientColor?: string;
    gradientPosition?: 'top' | 'bottom' | 'left' | 'right';
    gradientStyle?: 'linear' | 'soft' | 'intense' | 'radial' | 'bar';
    gradientHeight?: number;
    gradientWidth?: number;
    gradientOpacity?: number;
  };
  captions?: Array<{
    startSec: number;
    endSec: number;
    text: string;
    emphasisWord?: string;
  }>;
}

const AUDIO_FILTER_PRESETS: Record<string, string> = {
  off: '',
  studio_voice:
    'highpass=f=85,equalizer=f=240:width_type=q:width=1:g=2,equalizer=f=3200:width_type=q:width=1.1:g=3.5,acompressor=threshold=-18dB:ratio=4:attack=8:release=160,volume=1.15,',
  podcast_warm:
    'highpass=f=70,equalizer=f=240:width_type=q:width=1:g=3.5,equalizer=f=3200:width_type=q:width=1.1:g=2,acompressor=threshold=-20dB:ratio=4:attack=8:release=160,volume=1.2,',
  crisp_broadcast:
    'highpass=f=110,equalizer=f=240:width_type=q:width=1:g=1,equalizer=f=3200:width_type=q:width=1.1:g=5,acompressor=threshold=-22dB:ratio=4:attack=8:release=160,volume=1.25,',
  noisy_room:
    'highpass=f=150,equalizer=f=240:width_type=q:width=1:g=-1,equalizer=f=3200:width_type=q:width=1.1:g=4.5,acompressor=threshold=-24dB:ratio=6:attack=8:release=160,volume=1.2,',
};

// Server-side FFmpeg audio enhancement fallback for media containers/codecs browsers cannot decode directly
app.post(
  '/api/audio/enhance-wav',
  express.raw({ type: 'application/octet-stream', limit: '26mb' }),
  async (req, res) => {
    const raw = req.body as Buffer;
    if (!Buffer.isBuffer(raw) || raw.length === 0) {
      res.status(400).json({ error: 'Audio payload is empty.' });
      return;
    }
    const presetKey = String(req.query.preset || 'studio_voice');
    const filterChain = (AUDIO_FILTER_PRESETS[presetKey] ?? AUDIO_FILTER_PRESETS.studio_voice).replace(/,$/, '');
    const startSec = clampVal(req.query.startSec, 0, 36000, 0);
    const durationSec = clampVal(req.query.durationSec, 1, 120, 60);

    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'audio_master_'));
    const inPath = path.join(workDir, 'input.bin');
    const outPath = path.join(workDir, 'mastered.wav');
    try {
      await fs.writeFile(inPath, raw);
      const args = ['-y'];
      if (startSec > 0.05) args.push('-ss', startSec.toFixed(2));
      args.push('-i', inPath, '-t', durationSec.toFixed(2), '-vn');
      if (filterChain) args.push('-af', filterChain);
      args.push('-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '2', outPath);
      await runFfmpeg(args, 60_000);

      const stat = await fs.stat(outPath);
      if (!stat.size || stat.size <= 44) {
        res.status(422).json({ error: 'No audible track found in this media file.' });
        return;
      }
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(stat.size));
      res.send(await fs.readFile(outPath));
    } catch (error) {
      console.error('Server audio enhance error:', getErrorMessage(error));
      res.status(500).json({ error: formatClientError('Audio enhancement failed', error) });
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }
);

function clampVal(n: unknown, min: number, max: number, fallback: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function hexToAssColor(hex: string | undefined, alphaHex = '00', fallbackRgb = 'FFFFFF'): string {
  const clean = typeof hex === 'string' ? hex.trim().replace(/^#/, '') : '';
  const rgb = /^[0-9a-fA-F]{6}$/.test(clean) ? clean.toUpperCase() : fallbackRgb;
  const r = rgb.slice(0, 2);
  const g = rgb.slice(2, 4);
  const b = rgb.slice(4, 6);
  return `&H${alphaHex}${b}${g}${r}`;
}

function formatAssTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const totalCs = Math.round(safe * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(input: string): string {
  return input
    .replace(/\\/g, '')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapCaptionLines(text: string, maxCharsPerLine: number): string[] {
  const words = text.split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (test.length > maxCharsPerLine && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function buildAssContent(
  meta: RenderMetaPayload,
  width: number,
  height: number,
  clipDurationSec: number
): string {
  const style = meta.captionStyle || {};
  const previewBaseW = width > height ? 560 : width === height ? 360 : 330;
  const pxScale = width / previewBaseW;
  const baseSizeScale = width > height ? 0.64 : width === height ? 0.78 : height / width < 1.5 ? 0.88 : 1;
  const rawFontSize = clampVal(style.fontSize, 14, 72, 28);
  // Match Studio CSS pixel cap height (libass sizes by full ascent+descent box, ~18% larger visually)
  const fontPx = Math.max(22, Math.min(96, Math.round(rawFontSize * baseSizeScale * pxScale * 0.86)));
  const lineHeightPx = Math.round(fontPx * 1.18);

  const alignment = style.alignment === 'left' || style.alignment === 'right' ? style.alignment : 'center';
  const anCode = alignment === 'left' ? 4 : alignment === 'right' ? 6 : 5;
  const maxWidthPct = clampVal(style.maxWidthPct, 28, 94, width > height ? 80 : 88);
  const boxMaxW = Math.round((maxWidthPct / 100) * width);
  const centerX = Math.round((clampVal(style.horizontalOffset, 5, 95, 50) / 100) * width);
  const posY = Math.round((clampVal(style.verticalOffset, 5, 95, 76) / 100) * height);

  const preset = typeof style.preset === 'string' ? style.preset : 'highlight_active';
  const isBoxPreset =
    preset === 'clean_box' ||
    preset === 'box_highlight' ||
    preset === 'frosted_glass' ||
    preset === 'accent_box' ||
    preset === 'cinema_strip';
  const isAccentBoxPreset = preset === 'accent_box';

  const rawTextHex =
    typeof style.textColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(style.textColor.trim())
      ? style.textColor.trim()
      : '#FFFFFF';
  const rawAccentHex =
    typeof style.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(style.accentColor.trim())
      ? style.accentColor.trim()
      : '#2563EB';
  const safeTextHex =
    isAccentBoxPreset && rawTextHex.toLowerCase() === rawAccentHex.toLowerCase()
      ? '#FFFFFF'
      : rawTextHex;

  const primaryColor = hexToAssColor(safeTextHex, '00', 'FFFFFF');
  const accentColor = hexToAssColor(rawAccentHex, '00', '2563EB');

  // Text layer always uses BorderStyle=1 so libass never draws sharp 90° rectangular per-line boxes.
  // Box presets draw a single crisp rounded-corner vector rectangle via {\p1} on Layer 1 behind text.
  let outlineW = 0;
  let shadowW = Math.max(1, Math.round(2 * pxScale * 0.5));
  let outlineColor = '&H80000000';
  let backColor = '&H80000000';

  if (preset === 'clean_box' || preset === 'box_highlight' || preset === 'cinema_strip') {
    outlineW = 0;
    shadowW = Math.max(1, Math.round(pxScale * 0.45));
    outlineColor = '&HFF000000';
    backColor = '&H80000000';
  } else if (preset === 'frosted_glass') {
    outlineW = 0;
    shadowW = Math.max(1, Math.round(pxScale * 0.45));
    outlineColor = '&HFF000000';
    backColor = '&H80000000';
  } else if (preset === 'accent_box') {
    outlineW = 0;
    shadowW = Math.max(1, Math.round(pxScale * 0.35));
    outlineColor = '&HFF000000';
    backColor = '&HB8000000';
  } else if (preset === 'bold_outline' || preset === 'outline_highlight') {
    outlineW = Math.max(3, Math.round(fontPx * 0.1));
    shadowW = Math.max(2, Math.round(fontPx * 0.06));
    outlineColor = hexToAssColor('#020617', '00', '020617');
    backColor = '&H59000000';
  } else if (preset === 'minimal_shadow') {
    outlineW = 0;
    shadowW = Math.max(2, Math.round(fontPx * 0.08));
    outlineColor = '&HFF000000';
    backColor = '&H2E000000';
  } else if (preset === 'neon_glow') {
    outlineW = Math.max(2, Math.round(fontPx * 0.07));
    shadowW = Math.max(2, Math.round(fontPx * 0.08));
    outlineColor = hexToAssColor(rawAccentHex, '55', '2563EB');
    backColor = hexToAssColor(rawAccentHex, '70', '2563EB');
  } else {
    // highlight_active / default
    outlineW = Math.max(1, Math.round(fontPx * 0.04));
    shadowW = Math.max(1, Math.round(fontPx * 0.05));
    outlineColor = '&H66000000';
    backColor = '&H80000000';
  }

  // Exact Studio RGBA box fills converted to ASS &HAABBGGRR (alpha 00=opaque, FF=transparent)
  let boxFillAss = '&H38170602'; // clean_box & box_highlight: rgba(2, 6, 17, 0.78) == bg-slate-950/78
  let boxAlphaAss = '38';
  let boxBorderAss = '&HFF000000';
  let boxBorderPx = 0;
  let boxRadiusPx = Math.max(6, Math.round(8 * pxScale)); // rounded-lg
  let padX = Math.max(10, Math.round(12 * pxScale)); // px-3
  let padY = Math.max(8, Math.round(8 * pxScale)); // py-2

  if (preset === 'frosted_glass') {
    boxFillAss = hexToAssColor('#0F172A', '00');
    boxAlphaAss = '8C'; // 45% opaque (bg-slate-900/45)
    boxBorderAss = '&HC0FFFFFF'; // border-white/25
    boxBorderPx = Math.max(1, Math.round(pxScale * 0.7));
    boxRadiusPx = Math.max(8, Math.round(12 * pxScale)); // rounded-xl
    padX = Math.max(12, Math.round(14 * pxScale)); // px-3.5
  } else if (preset === 'accent_box') {
    boxFillAss = hexToAssColor(rawAccentHex, '00', '2563EB');
    boxAlphaAss = '00'; // 100% opaque accentColor
    boxRadiusPx = Math.max(6, Math.round(8 * pxScale)); // rounded-lg
  } else if (preset === 'cinema_strip') {
    boxFillAss = hexToAssColor('#000000', '00');
    boxAlphaAss = '1F'; // 88% opaque (bg-black/88)
    boxRadiusPx = Math.max(5, Math.round(6 * pxScale)); // rounded-md
  } else {
    // clean_box & box_highlight
    boxFillAss = hexToAssColor('#020617', '00');
    boxAlphaAss = '38'; // 78% opaque (rgba(2, 6, 17, 0.78))
    boxRadiusPx = Math.max(6, Math.round(8 * pxScale)); // rounded-lg
  }

  const wmFontPx = Math.max(18, Math.round(width * 0.028));
  const wmMarginX = Math.round(width * 0.05);
  const wmMarginY = Math.round(height * 0.045);

  const lines: string[] = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Caption,Noto Sans,${fontPx},${primaryColor},${accentColor},${outlineColor},${backColor},-1,0,0,0,100,100,0,0,1,${outlineW},${shadowW},${anCode},0,0,0,1`,
    `Style: BoxDraw,Noto Sans,10,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: Watermark,Noto Sans,${wmFontPx},&H20FFFFFF,&H00FFFFFF,&H90000000,&H80000000,-1,0,0,0,100,100,0,0,1,2,1,7,${wmMarginX},${wmMarginX},${wmMarginY},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const watermark = escapeAssText(typeof style.brandWatermark === 'string' ? style.brandWatermark.slice(0, 60) : '');
  if (watermark) {
    lines.push(
      `Dialogue: 1,0:00:00.00,${formatAssTimestamp(clipDurationSec)},Watermark,,0,0,0,,${watermark}`
    );
  }

  if (meta.burnCaptions && Array.isArray(meta.captions) && meta.captions.length > 0) {
    const innerMaxW = Math.max(fontPx * 4, boxMaxW - (isBoxPreset ? padX * 2 : 0));
    const highlightPresets = new Set([
      'highlight_active',
      'box_highlight',
      'outline_highlight',
      'frosted_glass',
      'cinema_strip',
      'neon_glow',
    ]);

    for (const seg of meta.captions.slice(0, 80)) {
      const text = escapeAssText(typeof seg.text === 'string' ? seg.text : '');
      if (!text) continue;
      const segStart = clampVal(seg.startSec, 0, clipDurationSec, 0);
      const segEnd = clampVal(seg.endSec, segStart + 0.1, clipDurationSec, Math.min(clipDurationSec, segStart + 3));
      if (segEnd <= segStart) continue;

      const startTs = formatAssTimestamp(segStart);
      const endTs = formatAssTimestamp(segEnd);
      const emphasis = escapeAssText(typeof seg.emphasisWord === 'string' ? seg.emphasisWord : '').toLowerCase();
      const wrapped = wrapTextByEstimatedWidth(text, fontPx, innerMaxW * 0.94);

      // Compute unified box dimensions matching Studio preview's single rounded div
      const measuredMaxLineW = wrapped.reduce(
        (maxW, row) => Math.max(maxW, estimateBoldSansWidthPx(row, fontPx)),
        fontPx * 2
      );
      const drawW = isBoxPreset
        ? Math.min(boxMaxW, Math.max(Math.round(measuredMaxLineW + padX * 2.4), Math.round(boxMaxW * 0.35)))
        : boxMaxW;
      const drawH = Math.round(wrapped.length * lineHeightPx + (isBoxPreset ? padY * 2.2 : 0));
      const boxLeft = Math.round(Math.max(8, Math.min(width - drawW - 8, centerX - drawW / 2)));
      const boxTop = Math.round(Math.max(8, Math.min(height - drawH - 8, posY - drawH / 2)));

      if (isBoxPreset) {
        const rrPath = buildRoundedRectAssPath(drawW, drawH, boxRadiusPx);
        const bordTag =
          boxBorderPx > 0
            ? `\\bord${boxBorderPx}\\3c${boxBorderAss.slice(4) ? `&H${boxBorderAss.slice(4)}&` : '&HFFFFFF&'}\\3a&H${boxBorderAss.slice(2, 4)}&`
            : '\\bord0';
        lines.push(
          `Dialogue: 1,${startTs},${endTs},BoxDraw,,0,0,0,,{\\an7\\pos(${boxLeft},${boxTop})\\shad0${bordTag}\\1c${boxFillAss}\\1a&H${boxAlphaAss}&\\p1}${rrPath}{\\p0}`
        );
        if (preset === 'cinema_strip') {
          const barH = Math.max(3, Math.round(2.5 * pxScale));
          const barPath = buildBottomBarAssPath(drawW, drawH, barH, boxRadiusPx);
          lines.push(
            `Dialogue: 1,${startTs},${endTs},BoxDraw,,0,0,0,,{\\an7\\pos(${boxLeft},${boxTop})\\shad0\\bord0\\1c${accentColor}\\1a&H00&\\p1}${barPath}{\\p0}`
          );
        }
      }

      const textPosX =
        alignment === 'left'
          ? boxLeft + (isBoxPreset ? padX : 0)
          : alignment === 'right'
            ? boxLeft + drawW - (isBoxPreset ? padX : 0)
            : Math.round(boxLeft + drawW / 2);
      const textPosY = Math.round(boxTop + drawH / 2);

      const renderedText = wrapped
        .map((row) => {
          if (!highlightPresets.has(preset) || !emphasis) return row;
          return row
            .split(' ')
            .map((word) => {
              const clean = word.replace(/[^a-zA-Z0-9'-]/g, '').toLowerCase();
              if (clean && clean === emphasis) {
                return `{\\c${accentColor}&}${word}{\\c${primaryColor}&}`;
              }
              return word;
            })
            .join(' ');
        })
        .join('\\N');

      lines.push(
        `Dialogue: 2,${startTs},${endTs},Caption,,0,0,0,,{\\an${anCode}\\pos(${textPosX},${textPosY})}${renderedText}`
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

function parseFrameRate(raw: unknown): number {
  const s = String(raw || '').trim();
  const parts = s.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      const fps = num / den;
      // Ignore bogus WebM 1000/1 timebase rates
      if (fps >= 1 && fps <= 120) return fps;
    }
  } else {
    const fps = Number(s);
    if (Number.isFinite(fps) && fps >= 1 && fps <= 120) return fps;
  }
  return 0;
}

async function probeMedia(filePath: string): Promise<{
  durationSec: number;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec: string;
  audioCodec: string;
  pixFmt: string;
  width: number;
  height: number;
  fps: number;
}> {
  return new Promise((resolve) => {
    execFile(
      'ffprobe',
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 15000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve({
            durationSec: 0,
            hasVideo: true,
            hasAudio: false,
            videoCodec: '',
            audioCodec: '',
            pixFmt: '',
            width: 0,
            height: 0,
            fps: 0,
          });
          return;
        }
        try {
          const parsed = JSON.parse(stdout) as {
            format?: { duration?: string };
            streams?: Array<{
              codec_type?: string;
              codec_name?: string;
              pix_fmt?: string;
              width?: number;
              height?: number;
              avg_frame_rate?: string;
              r_frame_rate?: string;
              duration?: string;
            }>;
          };
          const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
          const videoStream = streams.find((s) => s.codec_type === 'video');
          const audioStream = streams.find((s) => s.codec_type === 'audio');
          const hasVideo = Boolean(videoStream);
          const hasAudio = Boolean(audioStream);
          const fmtDur = Number(parsed.format?.duration);
          const vidDur = Number(videoStream?.duration);
          const durationSec =
            Number.isFinite(fmtDur) && fmtDur > 0
              ? fmtDur
              : Number.isFinite(vidDur) && vidDur > 0
                ? vidDur
                : 0;
          const avgFps = parseFrameRate(videoStream?.avg_frame_rate);
          const rFps = parseFrameRate(videoStream?.r_frame_rate);
          resolve({
            durationSec,
            hasVideo,
            hasAudio,
            videoCodec: String(videoStream?.codec_name || '').toLowerCase(),
            audioCodec: String(audioStream?.codec_name || '').toLowerCase(),
            pixFmt: String(videoStream?.pix_fmt || '').toLowerCase(),
            width: Number.isFinite(Number(videoStream?.width)) ? Number(videoStream?.width) : 0,
            height: Number.isFinite(Number(videoStream?.height)) ? Number(videoStream?.height) : 0,
            fps: avgFps > 0 ? avgFps : rFps,
          });
        } catch {
          resolve({
            durationSec: 0,
            hasVideo: true,
            hasAudio: false,
            videoCodec: '',
            audioCodec: '',
            pixFmt: '',
            width: 0,
            height: 0,
            fps: 0,
          });
        }
      }
    );
  });
}

// Exact server-side MP4 renderer for uploaded/attached source videos:
// Guarantees exact reel duration, original music/sound, optional caption voice ducking, framing & optional captions.
interface RenderUploadSession {
  id: string;
  dir: string;
  createdAt: number;
  bytes: {
    source: number;
    voice: number;
    background: number;
    customSfx: number;
    customMusic: number;
  };
}

const RENDER_UPLOAD_SESSIONS = new Map<string, RenderUploadSession>();
const RENDER_UPLOAD_TTL_MS = 15 * 60 * 1000;
const MAX_UPLOAD_SOURCE_BYTES = 500 * 1024 * 1024;
const MAX_UPLOAD_VOICE_BYTES = 26 * 1024 * 1024;
const MAX_UPLOAD_BG_BYTES = 65 * 1024 * 1024;
const MAX_UPLOAD_CUSTOM_SFX_BYTES = 26 * 1024 * 1024;
const MAX_UPLOAD_CUSTOM_MUSIC_BYTES = 26 * 1024 * 1024;

function cleanupExpiredRenderSessions(): void {
  const now = Date.now();
  for (const [id, session] of RENDER_UPLOAD_SESSIONS.entries()) {
    if (now - session.createdAt > RENDER_UPLOAD_TTL_MS) {
      RENDER_UPLOAD_SESSIONS.delete(id);
      void fs.rm(session.dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

setInterval(cleanupExpiredRenderSessions, 5 * 60 * 1000).unref();

async function executeReelRender(params: {
  meta: RenderMetaPayload;
  sourcePath: string;
  voicePath: string | null;
  bgPath: string | null;
  customSfxPath?: string | null;
  customMusicPath?: string | null;
  workDir: string;
  outFormat: ExportVideoFormat;
  shouldStage: boolean;
  filenameParam: string;
  res: express.Response;
}): Promise<void> {
  const { meta, sourcePath, voicePath, bgPath, customSfxPath, customMusicPath, workDir, outFormat, shouldStage, filenameParam, res } = params;
  const fmtCfg = getFormatEncodingConfig(outFormat, 'fast');
  const outExt = fmtCfg.ext;
  const outMime = fmtCfg.mime;
  const assPath = path.join(workDir, 'captions.ass');
  const sfxPath = path.join(workDir, 'sfx.wav');
  const outputPath = path.join(workDir, `output.${outExt}`);

  const sourceInfo = await probeMedia(sourcePath);
  if (!sourceInfo.hasVideo && !sourceInfo.hasAudio) {
    res.status(400).json({ error: 'Uploaded file does not contain a playable video or audio track.' });
    return;
  }
  const isAudioOnlySource = !sourceInfo.hasVideo && sourceInfo.hasAudio;

  const actualSrcDur =
    sourceInfo.durationSec > 0 ? sourceInfo.durationSec : await measureDecodedDurationSec(sourcePath);

  const requestedW = clampVal(meta.width, 256, 1920, 720);
  const requestedH = clampVal(meta.height, 256, 1920, 1280);
  const outW = Math.max(256, Math.floor(requestedW / 2) * 2);
  const outH = Math.max(256, Math.floor(requestedH / 2) * 2);

  const requestedStart = Math.max(0, Number(meta.startSec) || 0);
  const requestedDuration = clampVal(meta.durationSec, 1, 120, 30);

  let safeStartSec = requestedStart;
  let shouldLoopSource = false;
  const safeDurationSec = requestedDuration;
  if (actualSrcDur > 0) {
    if (actualSrcDur + 0.5 < requestedDuration) {
      safeStartSec = 0;
      shouldLoopSource = true;
    } else if (safeStartSec + requestedDuration > actualSrcDur) {
      safeStartSec = Math.max(0, actualSrcDur - requestedDuration);
    }
  }

  const focalX = clampVal(meta.focalX, 0, 100, 50) / 100;
  const focalY = clampVal(meta.focalY, 0, 100, 45) / 100;
  const scaleFactor = clampVal(meta.videoScale, 50, 300, 100) / 100;
  const scaledW = Math.max(64, Math.ceil((outW * scaleFactor) / 2) * 2);
  const scaledH = Math.max(64, Math.ceil((outH * scaleFactor) / 2) * 2);
  const fitMode = meta.fitMode === 'cover' ? 'cover' : 'contain_blur';

  const hasVoice = Boolean(voicePath);
  const hasBgUpload = Boolean(bgPath);
  const sfxWav = renderSfxTrackWav(meta.sfxCues, safeDurationSec, meta.sfxVolume);
  const hasSfx = Boolean(sfxWav && sfxWav.length > 44);
  if (hasSfx && sfxWav) {
    await fs.writeFile(sfxPath, sfxWav);
  }

  let useSolidColorCanvas = false;
  let useCustomBg = false;
  if (hasBgUpload && bgPath) {
    if (meta.backgroundMediaType === 'image') {
      useCustomBg = true;
    } else {
      const bgProbe = await probeMedia(bgPath);
      if (bgProbe.hasVideo) {
        useCustomBg = true;
      } else if (isAudioOnlySource) {
        useSolidColorCanvas = true;
      }
    }
  } else if (isAudioOnlySource) {
    useSolidColorCanvas = true;
  }

  const filterParts: string[] = [];
  if (useSolidColorCanvas) {
    filterParts.push(`[0:v]scale=${outW}:${outH},format=yuv420p[vbase]`);
  } else if (fitMode === 'contain_blur') {
    const blurScale = Math.min(1, 240 / Math.max(outW, outH));
    const blurW = Math.max(64, Math.round((outW * blurScale) / 2) * 2);
    const blurH = Math.max(64, Math.round((outH * blurScale) / 2) * 2);
    filterParts.push(
      `[0:v]split=2[bg][fg]`,
      `[bg]scale=${blurW}:${blurH}:force_original_aspect_ratio=increase,crop=${blurW}:${blurH},boxblur=5:2,eq=brightness=-0.16,scale=${outW}:${outH}:flags=bilinear[bgout]`,
      `[fg]scale=${scaledW}:${scaledH}:force_original_aspect_ratio=decrease[fgout]`,
      `[bgout][fgout]overlay=(W-w)*${focalX.toFixed(4)}:(H-h)*${focalY.toFixed(4)}[vbase]`
    );
  } else if (scaleFactor < 0.995) {
    filterParts.push(
      `[0:v]split=2[bg][fg]`,
      `[bg]scale=${outW}:${outH},drawbox=t=fill:color=0x0F172A[bgout]`,
      `[fg]scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${scaledW}:${scaledH}:(iw-${scaledW})*${focalX.toFixed(4)}:(ih-${scaledH})*${focalY.toFixed(4)}[fgout]`,
      `[bgout][fgout]overlay=(W-w)*${focalX.toFixed(4)}:(H-h)*${focalY.toFixed(4)}[vbase]`
    );
  } else {
    filterParts.push(
      `[0:v]scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${outW}:${outH}:(iw-${outW})*${focalX.toFixed(4)}:(ih-${outH})*${focalY.toFixed(4)}[vbase]`
    );
  }

  const gradientPath = path.join(workDir, 'gradient.png');
  const gradientPng = renderGradientOverlayPng(outW, outH, meta.captionStyle);
  const hasGradient = Boolean(gradientPng && gradientPng.length > 0);
  if (hasGradient && gradientPng) {
    await fs.writeFile(gradientPath, gradientPng);
  }

  const shouldWriteAss =
    Boolean(meta.burnCaptions && Array.isArray(meta.captions) && meta.captions.length > 0) ||
    Boolean(meta.captionStyle?.brandWatermark?.trim());

  let assContentForRun: string | null = null;
  if (shouldWriteAss) {
    assContentForRun = buildAssContent(meta, outW, outH, safeDurationSec);
    await fs.writeFile(assPath, assContentForRun, 'utf8');
  }

  let sourceHasAudibleAudio = sourceInfo.hasAudio;
  if (sourceInfo.hasAudio) {
    // Check volume right where the clip actually starts, not always at 0s (quiet intros must not drop real audio)
    const srcMeanDb = await detectMeanVolumeDb(sourcePath, safeStartSec, Math.min(20, safeDurationSec));
    if (srcMeanDb !== null && srcMeanDb < -48) {
      sourceHasAudibleAudio = false;
    }
  }

  const presetFilter =
    AUDIO_FILTER_PRESETS[meta.audioPreset || 'off'] !== undefined
      ? AUDIO_FILTER_PRESETS[meta.audioPreset || 'off']
      : '';
  let hasCustomMusic = Boolean(customMusicPath);
  if (hasCustomMusic && customMusicPath) {
    try {
      const cmInfo = await probeMedia(customMusicPath);
      if (!cmInfo.hasAudio) {
        hasCustomMusic = false;
      }
    } catch {
      hasCustomMusic = false;
    }
  }
  const requestedBeatId =
    typeof meta.musicTrackId === 'string' &&
    meta.musicTrackId !== 'none' &&
    !meta.musicTrackId.startsWith('custom:')
      ? meta.musicTrackId
      : '';
  const hasExplicitBeat = hasCustomMusic || requestedBeatId.length > 0;
  const musicSpec = buildAmbientMusicSpec(safeDurationSec, requestedBeatId || 'lofi_chill');

  const runRenderWithAudioMode = async (useSourceAudio: boolean): Promise<void> => {
    const renderFilters = [...filterParts];
    const ffmpegArgs: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-fflags', '+genpts'];
    let nextInputIdx = 0;
    let audioSourceInputIdx = 0;

    if (useCustomBg || useSolidColorCanvas) {
      if (useSolidColorCanvas) {
        ffmpegArgs.push('-f', 'lavfi', '-i', `color=c=0x0F172A:s=${outW}x${outH}:r=30`);
      } else if (meta.backgroundMediaType === 'image' && bgPath) {
        ffmpegArgs.push('-loop', '1', '-framerate', '30', '-i', bgPath);
      } else if (bgPath) {
        ffmpegArgs.push('-stream_loop', '-1', '-i', bgPath);
      }
      nextInputIdx = 1;

      if (shouldLoopSource) {
        ffmpegArgs.push('-stream_loop', '-1');
      }
      if (safeStartSec > 0) {
        ffmpegArgs.push('-ss', safeStartSec.toFixed(3));
      }
      ffmpegArgs.push('-i', sourcePath);
      audioSourceInputIdx = 1;
      nextInputIdx = 2;
    } else {
      if (shouldLoopSource) {
        ffmpegArgs.push('-stream_loop', '-1');
      }
      if (safeStartSec > 0) {
        ffmpegArgs.push('-ss', safeStartSec.toFixed(3));
      }
      ffmpegArgs.push('-i', sourcePath);
      audioSourceInputIdx = 0;
      nextInputIdx = 1;
    }

    let gradInputIdx = -1;
    if (hasGradient) {
      gradInputIdx = nextInputIdx++;
      ffmpegArgs.push('-i', gradientPath);
    }

    let voiceInputIdx = -1;
    if (hasVoice && voicePath) {
      voiceInputIdx = nextInputIdx++;
      ffmpegArgs.push('-i', voicePath);
    }
    let sfxInputIdx = -1;
    if (hasSfx) {
      sfxInputIdx = nextInputIdx++;
      ffmpegArgs.push('-i', sfxPath);
    }
    let customSfxInputIdx = -1;
    if (customSfxPath) {
      customSfxInputIdx = nextInputIdx++;
      ffmpegArgs.push('-i', customSfxPath);
    }
    let musicInputIdx = -1;
    let usingCustomMusicInput = false;
    if (hasCustomMusic && customMusicPath) {
      musicInputIdx = nextInputIdx++;
      usingCustomMusicInput = true;
      ffmpegArgs.push('-stream_loop', '-1', '-i', customMusicPath);
    } else if (!useSourceAudio || hasExplicitBeat) {
      musicInputIdx = nextInputIdx++;
      ffmpegArgs.push('-f', 'lavfi', '-i', musicSpec.lavfiInput);
    }

    // Apply optional custom gradient overlay BEFORE captions/watermark so text stays crisp
    const videoPrepLabel = gradInputIdx >= 0 ? '[vgrad]' : '[vbase]';
    if (gradInputIdx >= 0) {
      renderFilters.push(
        `[${gradInputIdx}:v]scale=${outW}:${outH}:flags=bilinear,format=rgba[gradovl]`,
        `[vbase][gradovl]overlay=0:0:format=auto[vgrad]`
      );
    }
    if (shouldWriteAss && assContentForRun) {
      const escapedAssPath = assPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
      renderFilters.push(`${videoPrepLabel}setpts=PTS-STARTPTS,fps=30,setsar=1,ass=${escapedAssPath},format=yuv420p[vout]`);
    } else {
      renderFilters.push(`${videoPrepLabel}setpts=PTS-STARTPTS,fps=30,setsar=1,format=yuv420p[vout]`);
    }

    const mixNum = (val: unknown, fallback: number) =>
      typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(1.5, val)) : fallback;
    const duckEnabled = meta.duckingEnabled !== false;
    const safeDuckLevel =
      typeof meta.duckLevel === 'number' && Number.isFinite(meta.duckLevel)
        ? Math.max(0.05, Math.min(0.9, meta.duckLevel))
        : 0.28;
    const duckFactor = hasVoice && duckEnabled && !meta.overlayNoDuck ? safeDuckLevel : 1.0;

    const mixInputs: string[] = [];
    if (useSourceAudio) {
      const bgVol = (mixNum(meta.sourceVolume, 1.0) * duckFactor).toFixed(2);
      renderFilters.push(
        `[${audioSourceInputIdx}:a]aresample=async=1000:first_pts=0,asetpts=N/SR/TB,${presetFilter}volume=${bgVol},apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)}[srca]`
      );
      mixInputs.push('[srca]');
    }
    if (musicInputIdx >= 0) {
      const baseMusicVol = hasExplicitBeat ? mixNum(meta.musicVolume, 0.35) : mixNum(meta.musicVolume, 0.55);
      const musicVol = (baseMusicVol * duckFactor).toFixed(2);
      const fadeOutDur = Math.min(1.2, Math.max(0.25, safeDurationSec * 0.15));
      const fadeOutStart = Math.max(0, safeDurationSec - fadeOutDur).toFixed(2);
      if (usingCustomMusicInput) {
        renderFilters.push(
          `[${musicInputIdx}:a]aresample=async=1000:first_pts=0,aformat=sample_rates=48000:channel_layouts=stereo,asetpts=N/SR/TB,apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)},afade=t=in:st=0:d=0.2,afade=t=out:st=${fadeOutStart}:d=${fadeOutDur.toFixed(2)},volume=${musicVol}[bgmusic]`
        );
      } else {
        renderFilters.push(
          `[${musicInputIdx}:a]${musicSpec.audioFilter},aformat=sample_rates=48000:channel_layouts=stereo,volume=${musicVol},apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)}[bgmusic]`
        );
      }
      mixInputs.push('[bgmusic]');
    }
    if (voiceInputIdx >= 0) {
      const voVol = mixNum(meta.voiceVolume, 1.0).toFixed(2);
      renderFilters.push(`[${voiceInputIdx}:a]volume=${voVol},apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)}[voa]`);
      mixInputs.push('[voa]');
    }
    if (sfxInputIdx >= 0) {
      renderFilters.push(`[${sfxInputIdx}:a]volume=1.0,apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)}[sfxa]`);
      mixInputs.push('[sfxa]');
    }
    if (customSfxInputIdx >= 0) {
      renderFilters.push(`[${customSfxInputIdx}:a]volume=1.0,apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)}[csfxa]`);
      mixInputs.push('[csfxa]');
    }

    if (mixInputs.length === 1) {
      renderFilters.push(`${mixInputs[0]}asetpts=N/SR/TB,alimiter=limit=0.95:level=false[aout]`);
    } else {
      renderFilters.push(
        `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95:level=false,asetpts=N/SR/TB[aout]`
      );
    }

    ffmpegArgs.push(
      '-t',
      safeDurationSec.toFixed(3),
      '-filter_complex',
      renderFilters.join(';'),
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      '-vsync',
      'cfr',
      ...fmtCfg.videoArgs,
      ...fmtCfg.audioArgs,
      ...fmtCfg.extraArgs,
      outputPath
    );

    await runFfmpeg(ffmpegArgs, 150000);
  };

  try {
    await runRenderWithAudioMode(sourceHasAudibleAudio);
  } catch (renderErr) {
    const msg = getErrorMessage(renderErr);
    if (sourceHasAudibleAudio && !msg.includes('timed out')) {
      console.warn('Primary render failed with source audio; retrying with ambient music:', msg);
      await runRenderWithAudioMode(false);
    } else {
      throw renderErr;
    }
  }

  const outInfo = await probeMedia(outputPath);
  const outStat = await fs.stat(outputPath);
  if (outStat.size === 0) {
    res.status(500).json({ error: 'Video render produced an empty file.' });
    return;
  }

  const finalDur = outInfo.durationSec > 0 ? outInfo.durationSec : safeDurationSec;
  if (shouldStage) {
    const rawFn = filenameParam || `reel-creator.${outExt}`;
    const safeFn = rawFn.replace(/\.(mp4|webm|mov|mkv|avi)$/i, '') + `.${outExt}`;
    const staged = await stageExistingFileForDownload(outputPath, safeFn, outMime);
    res.status(200).json({
      token: staged.token,
      downloadUrl: `/api/downloads/${staged.token}`,
      filename: staged.filename,
      contentType: staged.contentType,
      size: staged.size,
      expiresAt: staged.expiresAt,
      durationSec: finalDur,
      hasAudio: outInfo.hasAudio,
    });
    return;
  }

  res.setHeader('Content-Type', outMime);
  res.setHeader('Content-Length', String(outStat.size));
  res.setHeader('X-Render-Duration', finalDur.toFixed(2));
  res.setHeader('X-Render-Width', String(outW));
  res.setHeader('X-Render-Height', String(outH));
  res.setHeader('X-Render-Has-Audio', outInfo.hasAudio ? 'true' : 'false');
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(outputPath);
    stream.on('error', reject);
    stream.on('end', resolve);
    res.on('close', resolve);
    stream.pipe(res);
  });
}

// Chunked upload session endpoints so large source/background videos bypass Cloud Run's 32 MiB HTTP body limit (413).
app.post('/api/video/upload-init', async (_req, res) => {
  cleanupExpiredRenderSessions();
  const id = crypto.randomUUID();
  const dir = path.join(os.tmpdir(), `reel-upload-${id}`);
  try {
    await fs.mkdir(dir, { recursive: true });
    RENDER_UPLOAD_SESSIONS.set(id, {
      id,
      dir,
      createdAt: Date.now(),
      bytes: { source: 0, voice: 0, background: 0, customSfx: 0, customMusic: 0 },
    });
    res.status(200).json({ uploadId: id });
  } catch (error) {
    res.status(500).json({ error: `Could not initialize upload session: ${getErrorMessage(error)}` });
  }
});

app.post(
  '/api/video/upload-chunk',
  express.raw({
    type: ['application/octet-stream'],
    limit: '12mb',
  }),
  async (req, res) => {
    const uploadId = typeof req.query.uploadId === 'string' ? req.query.uploadId.trim() : '';
    const fieldRaw = typeof req.query.field === 'string' ? req.query.field.trim() : '';
    if (
      !uploadId ||
      (fieldRaw !== 'source' &&
        fieldRaw !== 'voice' &&
        fieldRaw !== 'background' &&
        fieldRaw !== 'customSfx' &&
        fieldRaw !== 'customMusic')
    ) {
      res.status(400).json({ error: 'Invalid upload session or field.' });
      return;
    }
    const session = RENDER_UPLOAD_SESSIONS.get(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session expired. Please try again.' });
      return;
    }
    const chunk = req.body;
    if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
      res.status(400).json({ error: 'Empty upload chunk.' });
      return;
    }

    const limit =
      fieldRaw === 'source'
        ? MAX_UPLOAD_SOURCE_BYTES
        : fieldRaw === 'voice'
          ? MAX_UPLOAD_VOICE_BYTES
          : fieldRaw === 'customSfx'
            ? MAX_UPLOAD_CUSTOM_SFX_BYTES
            : fieldRaw === 'customMusic'
              ? MAX_UPLOAD_CUSTOM_MUSIC_BYTES
              : MAX_UPLOAD_BG_BYTES;
    const nextSize = session.bytes[fieldRaw] + chunk.length;
    if (nextSize > limit) {
      const limitMb = Math.round(limit / (1024 * 1024));
      res.status(413).json({ error: `Uploaded ${fieldRaw} file exceeds the ${limitMb} MB server limit.` });
      return;
    }

    const filename =
      fieldRaw === 'source'
        ? 'source.media'
        : fieldRaw === 'voice'
          ? 'voice.audio'
          : fieldRaw === 'customSfx'
            ? 'custom_sfx.wav'
            : fieldRaw === 'customMusic'
              ? 'custom_music.audio'
              : 'bg.media';
    const filePath = path.join(session.dir, filename);
    try {
      await fs.appendFile(filePath, chunk);
      session.bytes[fieldRaw] = nextSize;
      session.createdAt = Date.now();
      res.status(200).json({ ok: true, bytes: nextSize });
    } catch (error) {
      res.status(500).json({ error: `Could not store upload chunk: ${getErrorMessage(error)}` });
    }
  }
);

app.post('/api/video/render-session', express.json({ limit: '1mb' }), async (req, res) => {
  const body = (req.body || {}) as { uploadId?: string; meta?: RenderMetaPayload };
  const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
  const meta = body.meta && typeof body.meta === 'object' ? body.meta : null;
  if (!uploadId || !meta) {
    res.status(400).json({ error: 'Missing upload session ID or render metadata.' });
    return;
  }

  const session = RENDER_UPLOAD_SESSIONS.get(uploadId);
  if (!session) {
    res.status(404).json({ error: 'Upload session not found or expired.' });
    return;
  }
  RENDER_UPLOAD_SESSIONS.delete(uploadId);

  const sourcePath = path.join(session.dir, 'source.media');
  const voicePath = session.bytes.voice > 0 ? path.join(session.dir, 'voice.audio') : null;
  const bgPath = session.bytes.background > 0 ? path.join(session.dir, 'bg.media') : null;
  const customSfxPath = session.bytes.customSfx > 0 ? path.join(session.dir, 'custom_sfx.wav') : null;
  const customMusicPath = session.bytes.customMusic > 0 ? path.join(session.dir, 'custom_music.audio') : null;
  const outFormat = normalizeExportFormat(req.query.format || meta.format);
  const shouldStage = req.query.stage === '1' || req.query.stage === 'true';
  const filenameParam = typeof req.query.filename === 'string' ? req.query.filename : '';

  try {
    if (session.bytes.source === 0) {
      res.status(400).json({ error: 'Missing source media file.' });
      return;
    }
    await executeReelRender({
      meta,
      sourcePath,
      voicePath,
      bgPath,
      customSfxPath,
      customMusicPath,
      workDir: session.dir,
      outFormat,
      shouldStage,
      filenameParam,
      res,
    });
  } catch (error) {
    console.error('Server chunked render error:', getErrorMessage(error));
    if (!res.headersSent) {
      res.status(500).json({ error: `Could not render video: ${getErrorMessage(error)}` });
    }
  } finally {
    await fs.rm(session.dir, { recursive: true, force: true }).catch(() => {});
  }
});

// Single-shot fast path for small payloads (<= 12 MB).
app.post(
  '/api/video/render',
  express.raw({
    type: ['application/octet-stream'],
    limit: '125mb',
  }),
  async (req, res) => {
    const rawBody = req.body;
    if (!Buffer.isBuffer(rawBody) || rawBody.length < 16) {
      res.status(400).json({ error: 'Missing render payload.' });
      return;
    }

    const metaLen = rawBody.readUInt32BE(0);
    if (metaLen < 2 || metaLen > 65536 || 4 + metaLen + 4 > rawBody.length) {
      res.status(400).json({ error: 'Invalid render metadata header.' });
      return;
    }

    let meta: RenderMetaPayload;
    try {
      meta = JSON.parse(rawBody.subarray(4, 4 + metaLen).toString('utf8')) as RenderMetaPayload;
    } catch {
      res.status(400).json({ error: 'Malformed render metadata JSON.' });
      return;
    }

    const voiceLenOffset = 4 + metaLen;
    const voiceLen = rawBody.readUInt32BE(voiceLenOffset);
    const voiceStart = voiceLenOffset + 4;
    const voiceEnd = voiceStart + voiceLen;
    if (voiceLen > MAX_UPLOAD_VOICE_BYTES || voiceEnd >= rawBody.length) {
      res.status(400).json({ error: 'Invalid audio/video payload size.' });
      return;
    }

    const voiceBuffer = voiceLen > 0 ? rawBody.subarray(voiceStart, voiceEnd) : null;
    let sourceBuffer: Buffer;
    let bgBuffer: Buffer | null = null;
    if (meta.hasBackgroundMedia) {
      if (voiceEnd + 4 > rawBody.length) {
        res.status(400).json({ error: 'Invalid background media header.' });
        return;
      }
      const sourceLen = rawBody.readUInt32BE(voiceEnd);
      const sourceStart = voiceEnd + 4;
      const sourceEnd = sourceStart + sourceLen;
      if (sourceLen === 0 || sourceEnd + 4 > rawBody.length) {
        res.status(400).json({ error: 'Invalid source payload size.' });
        return;
      }
      const bgLen = rawBody.readUInt32BE(sourceEnd);
      const bgStart = sourceEnd + 4;
      const bgEnd = bgStart + bgLen;
      if (bgLen === 0 || bgLen > MAX_UPLOAD_BG_BYTES || bgEnd > rawBody.length) {
        res.status(400).json({ error: 'Invalid background media size.' });
        return;
      }
      sourceBuffer = rawBody.subarray(sourceStart, sourceEnd);
      bgBuffer = rawBody.subarray(bgStart, bgEnd);
    } else {
      sourceBuffer = rawBody.subarray(voiceEnd);
    }

    if (sourceBuffer.length === 0) {
      res.status(400).json({ error: 'Missing source media bytes.' });
      return;
    }

    const outFormat = normalizeExportFormat(req.query.format || meta.format);
    const shouldStage = req.query.stage === '1' || req.query.stage === 'true';
    const filenameParam = typeof req.query.filename === 'string' ? req.query.filename : '';
    const workDir = path.join(os.tmpdir(), `reel-render-${crypto.randomUUID()}`);
    const sourcePath = path.join(workDir, 'source.media');
    const voicePath = voiceBuffer && voiceBuffer.length > 0 ? path.join(workDir, 'voice.audio') : null;
    const bgPath =
      bgBuffer && bgBuffer.length > 0
        ? path.join(workDir, meta.backgroundMediaType === 'image' ? 'bg.img' : 'bg.video')
        : null;

    try {
      await fs.mkdir(workDir, { recursive: true });
      await fs.writeFile(sourcePath, sourceBuffer);
      if (voicePath && voiceBuffer) {
        await fs.writeFile(voicePath, voiceBuffer);
      }
      if (bgPath && bgBuffer) {
        await fs.writeFile(bgPath, bgBuffer);
      }
      await executeReelRender({
        meta,
        sourcePath,
        voicePath,
        bgPath,
        workDir,
        outFormat,
        shouldStage,
        filenameParam,
        res,
      });
    } catch (error) {
      console.error('Server MP4 render error:', getErrorMessage(error));
      if (!res.headersSent) {
        res.status(500).json({ error: `Could not render video: ${getErrorMessage(error)}` });
      }
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }
);

const ALLOWED_THUMBNAIL_HOSTS = new Set([
  'i.ytimg.com',
  'img.youtube.com',
  'images.unsplash.com',
  'images.pexels.com',
]);

function isAllowedThumbnailUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_THUMBNAIL_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

// Fast exact MP4 card renderer for sample/YouTube reels without an attached video file.
// Produces exact full reel duration, uncropped framing (contain_blur by default), optional captions,
// and guaranteed audible stereo music bed (+ optional voiceover narration) in ~2-4 seconds.
app.post(
  '/api/video/render-card',
  express.raw({
    type: ['application/octet-stream'],
    limit: '35mb',
  }),
  async (req, res) => {
    const rawBody = req.body;
    if (!Buffer.isBuffer(rawBody) || rawBody.length < 12) {
      res.status(400).json({ error: 'Missing render-card payload.' });
      return;
    }

    const metaLen = rawBody.readUInt32BE(0);
    if (metaLen < 2 || metaLen > 65536 || 4 + metaLen + 4 > rawBody.length) {
      res.status(400).json({ error: 'Invalid render-card metadata header.' });
      return;
    }

    let meta: RenderMetaPayload & { thumbnailUrl?: string };
    try {
      meta = JSON.parse(rawBody.subarray(4, 4 + metaLen).toString('utf8')) as RenderMetaPayload & {
        thumbnailUrl?: string;
      };
    } catch {
      res.status(400).json({ error: 'Malformed render-card metadata JSON.' });
      return;
    }

    const voiceLenOffset = 4 + metaLen;
    const voiceLen = rawBody.readUInt32BE(voiceLenOffset);
    const voiceStart = voiceLenOffset + 4;
    const voiceEnd = voiceStart + voiceLen;
    if (voiceLen > MAX_UPLOAD_VOICE_BYTES || voiceEnd > rawBody.length) {
      res.status(400).json({ error: 'Invalid audio payload size.' });
      return;
    }

    const voiceBuffer = voiceLen > 0 ? rawBody.subarray(voiceStart, voiceEnd) : null;
    const hasVoice = Boolean(voiceBuffer && voiceBuffer.length > 0);
    let customMusicBuffer: Buffer | null = null;
    if (voiceEnd + 4 <= rawBody.length) {
      const cmLen = rawBody.readUInt32BE(voiceEnd);
      const cmStart = voiceEnd + 4;
      const cmEnd = cmStart + cmLen;
      if (cmLen > 0 && cmLen <= MAX_UPLOAD_CUSTOM_MUSIC_BYTES && cmEnd <= rawBody.length) {
        customMusicBuffer = rawBody.subarray(cmStart, cmEnd);
      }
    }
    const hasCustomCardMusic = Boolean(customMusicBuffer && customMusicBuffer.length > 0);

    const outFormat = normalizeExportFormat(req.query.format || meta.format);
    const fmtCfg = getFormatEncodingConfig(outFormat, 'fast');
    const outExt = fmtCfg.ext;
    const outMime = fmtCfg.mime;
    const workDir = path.join(os.tmpdir(), `reel-card-${crypto.randomUUID()}`);
    const imagePath = path.join(workDir, 'thumb.img');
    const voicePath = path.join(workDir, 'voice.audio');
    const customMusicPath = path.join(workDir, 'custom_music.audio');
    const assPath = path.join(workDir, 'captions.ass');
    const outputPath = path.join(workDir, `output.${outExt}`);

    try {
      await fs.mkdir(workDir, { recursive: true });
      if (hasVoice && voiceBuffer) {
        await fs.writeFile(voicePath, voiceBuffer);
      }
      if (hasCustomCardMusic && customMusicBuffer) {
        await fs.writeFile(customMusicPath, customMusicBuffer);
      }

      const requestedW = clampVal(meta.width, 256, 1920, 720);
      const requestedH = clampVal(meta.height, 256, 1920, 1280);
      const outW = Math.max(256, Math.floor(requestedW / 2) * 2);
      const outH = Math.max(256, Math.floor(requestedH / 2) * 2);
      const safeDurationSec = clampVal(meta.durationSec, 3, 120, 30);

      let hasImage = false;
      const rawThumb = typeof meta.thumbnailUrl === 'string' ? meta.thumbnailUrl.trim() : '';
      const dataUrlMatch = rawThumb.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (dataUrlMatch) {
        try {
          const decoded = Buffer.from(dataUrlMatch[2], 'base64');
          if (decoded.length > 0 && decoded.length <= 4 * 1024 * 1024) {
            await fs.writeFile(imagePath, decoded);
            hasImage = true;
          }
        } catch {
          hasImage = false;
        }
      }

      if (!hasImage) {
        const safeThumbUrl = isAllowedThumbnailUrl(rawThumb);
        const ytIdMatch = safeThumbUrl?.match(/^https:\/\/(?:i\.ytimg\.com|img\.youtube\.com)\/vi\/([a-zA-Z0-9_-]{11})\//);
        const candidateThumbUrls = [
          ...(safeThumbUrl ? [safeThumbUrl] : []),
          ...(ytIdMatch ? [`https://i.ytimg.com/vi/${ytIdMatch[1]}/hqdefault.jpg`] : []),
        ].filter((u, idx, arr) => arr.indexOf(u) === idx);

        for (const candidateUrl of candidateThumbUrls) {
          try {
            const imgRes = await fetchWithTimeout(candidateUrl, {
              headers: { 'User-Agent': 'ReelCreator/1.0' },
            }, 8000);
            if (imgRes.ok) {
              const ctype = (imgRes.headers.get('content-type') || '').toLowerCase();
              if (ctype.startsWith('image/')) {
                const arrBuf = await imgRes.arrayBuffer();
                const buf = Buffer.from(arrBuf);
                if (buf.length > 0 && buf.length <= 10 * 1024 * 1024) {
                  await fs.writeFile(imagePath, buf);
                  hasImage = true;
                  break;
                }
              }
            }
          } catch {
            // Try next candidate
          }
        }
      }

      let validVoice = false;
      if (hasVoice) {
        const voiceProbe = await probeMedia(voicePath);
        validVoice = voiceProbe.hasAudio;
      }

      const focalX = clampVal(meta.focalX, 0, 100, 50) / 100;
      const focalY = clampVal(meta.focalY, 0, 100, 45) / 100;
      const scaleFactor = clampVal(meta.videoScale, 50, 300, 100) / 100;
      const scaledW = Math.max(64, Math.ceil((outW * scaleFactor) / 2) * 2);
      const scaledH = Math.max(64, Math.ceil((outH * scaleFactor) / 2) * 2);
      const fitMode = meta.fitMode === 'cover' ? 'cover' : 'contain_blur';

      // Pre-render the blurred/cropped frame ONCE into base.png (~80ms) and clone via tpad instead of
      // re-decoding the PNG or running boxblur on every frame. Speeds up 60s 1080x1920 renders ~6x!
      const baseFramePath = path.join(workDir, 'base.png');
      let hasBaseFrame = false;
      if (hasImage) {
        const singleFrameFilter =
          fitMode === 'contain_blur'
            ? `[0:v]split=2[bg][fg];[bg]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},setsar=1,boxblur=20:2,eq=brightness=-0.18[bgout];[fg]scale=${scaledW}:${scaledH}:force_original_aspect_ratio=decrease,setsar=1[fgout];[bgout][fgout]overlay=(W-w)*${focalX.toFixed(4)}:(H-h)*${focalY.toFixed(4)},setsar=1,format=rgb24[v]`
            : scaleFactor < 0.995
              ? `[0:v]split=2[bg][fg];[bg]scale=${outW}:${outH},setsar=1,drawbox=t=fill:color=0x0F172A[bgout];[fg]scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${scaledW}:${scaledH}:(iw-${scaledW})*${focalX.toFixed(4)}:(ih-${scaledH})*${focalY.toFixed(4)},setsar=1[fgout];[bgout][fgout]overlay=(W-w)*${focalX.toFixed(4)}:(H-h)*${focalY.toFixed(4)},setsar=1,format=rgb24[v]`
              : `[0:v]scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${outW}:${outH}:(iw-${outW})*${focalX.toFixed(4)}:(ih-${outH})*${focalY.toFixed(4)},setsar=1,format=rgb24[v]`;
        try {
          await runFfmpeg(
            [
              '-y',
              '-hide_banner',
              '-loglevel',
              'error',
              '-i',
              imagePath,
              '-filter_complex',
              singleFrameFilter,
              '-map',
              '[v]',
              '-frames:v',
              '1',
              baseFramePath,
            ],
            20000
          );
          hasBaseFrame = true;
        } catch {
          hasBaseFrame = false;
        }
      }

      const cardGradientPath = path.join(workDir, 'gradient.png');
      const cardGradientPng = renderGradientOverlayPng(outW, outH, meta.captionStyle);
      const hasCardGradient = Boolean(cardGradientPng && cardGradientPng.length > 0);
      if (hasCardGradient && cardGradientPng) {
        await fs.writeFile(cardGradientPath, cardGradientPng);
      }

      const shouldWriteAss =
        Boolean(meta.burnCaptions && Array.isArray(meta.captions) && meta.captions.length > 0) ||
        Boolean(meta.captionStyle?.brandWatermark?.trim());

      const totalFrames = Math.max(25, Math.round(safeDurationSec * 25));
      const zoomStep = Math.max(0.0001, 0.14 / totalFrames).toFixed(6);
      const filterParts: string[] = [];
      if (hasBaseFrame) {
        // Real smooth Ken Burns motion on every frame (~2-4s) so exported card videos never look frozen
        filterParts.push(
          `[0:v]zoompan=z='min(zoom+${zoomStep}\\,1.14)':d=${totalFrames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${outW}x${outH}:fps=25,setsar=1,setpts=PTS-STARTPTS,format=yuv420p[vbase]`
        );
      } else {
        filterParts.push(`[0:v]setsar=1,setpts=PTS-STARTPTS,format=yuv420p[vbase]`);
      }

      let validCustomCardMusic = hasCustomCardMusic;
      if (validCustomCardMusic) {
        try {
          const cmInfo = await probeMedia(customMusicPath);
          if (!cmInfo.hasAudio) {
            validCustomCardMusic = false;
          }
        } catch {
          validCustomCardMusic = false;
        }
      }
      const shouldStage = req.query.stage === '1' || req.query.stage === 'true';
      const userChoseNoMusic = meta.musicTrackId === 'none' && !validCustomCardMusic;
      const includeCardMusic = validCustomCardMusic || !userChoseNoMusic || !validVoice;
      const cardTrackId =
        typeof meta.musicTrackId === 'string' &&
        meta.musicTrackId !== 'none' &&
        !meta.musicTrackId.startsWith('custom:')
          ? meta.musicTrackId
          : 'lofi_chill';
      const musicSpec = buildAmbientMusicSpec(safeDurationSec, cardTrackId);
      const ffmpegArgs: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-fflags', '+genpts'];
      if (hasBaseFrame) {
        ffmpegArgs.push('-i', baseFramePath);
      } else {
        ffmpegArgs.push('-f', 'lavfi', '-i', `color=c=0x0F172A:s=${outW}x${outH}:r=25:d=${safeDurationSec.toFixed(2)}`);
      }

      let nextCardInputIdx = 1;
      let cardGradIdx = -1;
      if (hasCardGradient) {
        cardGradIdx = nextCardInputIdx++;
        ffmpegArgs.push('-i', cardGradientPath);
      }

      const cardVideoPrepLabel = cardGradIdx >= 0 ? '[vgrad]' : '[vbase]';
      if (cardGradIdx >= 0) {
        filterParts.push(
          `[${cardGradIdx}:v]scale=${outW}:${outH}:flags=bilinear,format=rgba[gradovl]`,
          `[vbase][gradovl]overlay=0:0:format=auto[vgrad]`
        );
      }

      if (shouldWriteAss) {
        const assContent = buildAssContent(meta, outW, outH, safeDurationSec);
        await fs.writeFile(assPath, assContent, 'utf8');
        const escapedAssPath = assPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
        filterParts.push(`${cardVideoPrepLabel}ass=${escapedAssPath},format=yuv420p[vout]`);
      } else {
        filterParts.push(`${cardVideoPrepLabel}format=yuv420p[vout]`);
      }

      const sfxPath = path.join(workDir, 'sfx.wav');
      const sfxWav = renderSfxTrackWav(meta.sfxCues, safeDurationSec, meta.sfxVolume);
      const hasSfx = Boolean(sfxWav && sfxWav.length > 44);
      if (hasSfx && sfxWav) {
        await fs.writeFile(sfxPath, sfxWav);
      }

      let voiceIdx = -1;
      if (validVoice) {
        voiceIdx = nextCardInputIdx++;
        ffmpegArgs.push('-i', voicePath);
      }
      let sfxIdx = -1;
      if (hasSfx) {
        sfxIdx = nextCardInputIdx++;
        ffmpegArgs.push('-i', sfxPath);
      }
      let musicIdx = -1;
      if (includeCardMusic) {
        musicIdx = nextCardInputIdx++;
        if (validCustomCardMusic) {
          ffmpegArgs.push('-stream_loop', '-1', '-i', customMusicPath);
        } else {
          ffmpegArgs.push('-f', 'lavfi', '-i', musicSpec.lavfiInput);
        }
      }

      const mixCardVol = (val: unknown, fallback: number) =>
        typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(1.5, val)) : fallback;
      const cardDuckEnabled = meta.duckingEnabled !== false;
      const cardDuckLevel =
        typeof meta.duckLevel === 'number' && Number.isFinite(meta.duckLevel)
          ? Math.max(0.05, Math.min(0.9, meta.duckLevel))
          : 0.32;
      const cardDuckFactor =
        validVoice && cardDuckEnabled && !meta.overlayNoDuck ? cardDuckLevel : 1.0;
      const musicVol = (mixCardVol(meta.musicVolume, 0.35) * cardDuckFactor).toFixed(2);
      const voiceVol = mixCardVol(meta.voiceVolume, 1.0).toFixed(2);
      const cardMixInputs: string[] = [];
      if (musicIdx >= 0) {
        const cardFadeOutDur = Math.min(1.2, Math.max(0.25, safeDurationSec * 0.15));
        const cardFadeOutStart = Math.max(0, safeDurationSec - cardFadeOutDur).toFixed(2);
        if (validCustomCardMusic) {
          filterParts.push(
            `[${musicIdx}:a]aresample=async=1000:first_pts=0,aformat=sample_rates=48000:channel_layouts=stereo,asetpts=N/SR/TB,apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)},afade=t=in:st=0:d=0.2,afade=t=out:st=${cardFadeOutStart}:d=${cardFadeOutDur.toFixed(2)},volume=${musicVol}[bgmusic]`
          );
        } else {
          filterParts.push(
            `[${musicIdx}:a]${musicSpec.audioFilter},aformat=sample_rates=48000:channel_layouts=stereo,volume=${musicVol},apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)},asetpts=N/SR/TB[bgmusic]`
          );
        }
        cardMixInputs.push('[bgmusic]');
      }
      if (voiceIdx >= 0) {
        filterParts.push(`[${voiceIdx}:a]aresample=async=1000:first_pts=0,volume=${voiceVol},apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)},asetpts=N/SR/TB[voa]`);
        cardMixInputs.push('[voa]');
      }
      if (sfxIdx >= 0) {
        filterParts.push(`[${sfxIdx}:a]volume=1.0,apad=whole_dur=${safeDurationSec.toFixed(3)},atrim=0:${safeDurationSec.toFixed(3)},asetpts=N/SR/TB[sfxa]`);
        cardMixInputs.push('[sfxa]');
      }
      if (cardMixInputs.length === 1) {
        filterParts.push(`${cardMixInputs[0]}alimiter=limit=0.95:level=false[aout]`);
      } else {
        filterParts.push(
          `${cardMixInputs.join('')}amix=inputs=${cardMixInputs.length}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95:level=false[aout]`
        );
      }

      const cleanExtraArgs = fmtCfg.extraArgs.filter((arg, idx, arr) => arg !== '-avoid_negative_ts' && arr[idx - 1] !== '-avoid_negative_ts');
      ffmpegArgs.push(
        '-t',
        safeDurationSec.toFixed(2),
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[vout]',
        '-map',
        '[aout]',
        '-vsync',
        'cfr',
        ...fmtCfg.videoArgs,
        ...fmtCfg.audioArgs,
        ...cleanExtraArgs,
        outputPath
      );

      await runFfmpeg(ffmpegArgs, 120000);

      const outInfo = await probeMedia(outputPath);
      const outStat = await fs.stat(outputPath);
      if (outStat.size === 0) {
        res.status(500).json({ error: 'Card render produced an empty file.' });
        return;
      }

      const finalDur = outInfo.durationSec > 0 ? outInfo.durationSec : safeDurationSec;
      if (shouldStage) {
        const rawFn = typeof req.query.filename === 'string' && req.query.filename ? req.query.filename : `reel-creator.${outExt}`;
        const safeFn = rawFn.replace(/\.(mp4|webm|mov|mkv|avi)$/i, '') + `.${outExt}`;
        const staged = await stageExistingFileForDownload(outputPath, safeFn, outMime);
        res.status(200).json({
          token: staged.token,
          downloadUrl: `/api/downloads/${staged.token}`,
          filename: staged.filename,
          contentType: staged.contentType,
          size: staged.size,
          expiresAt: staged.expiresAt,
          durationSec: finalDur,
          hasAudio: outInfo.hasAudio,
        });
        return;
      }

      const outBuffer = await fs.readFile(outputPath);
      res.setHeader('Content-Type', outMime);
      res.setHeader('Content-Length', String(outBuffer.length));
      res.setHeader('X-Render-Duration', finalDur.toFixed(2));
      res.setHeader('X-Render-Width', String(outW));
      res.setHeader('X-Render-Height', String(outH));
      res.setHeader('X-Render-Has-Audio', outInfo.hasAudio ? 'true' : 'false');
      res.status(200).send(outBuffer);
    } catch (error) {
      console.error('Server card render error:', getErrorMessage(error));
      res.status(500).json({ error: `Could not render reel video: ${getErrorMessage(error)}` });
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {
        // Ignore cleanup errors
      });
    }
  }
);

// Staged HTTP Download routes (helpers defined above /api/video/remux)
app.post(
  '/api/downloads/stage',
  express.raw({
    type: (req) => !String(req.headers['content-type'] || '').toLowerCase().includes('application/json'),
    limit: '50mb',
  }),
  async (req, res) => {
    const rawBody = req.body;
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
      res.status(400).json({ error: 'Missing file data to stage for download.' });
      return;
    }

    try {
      await ensureDownloadCapacity();

      const contentType = normalizeDownloadMime(req.query.mime);
      const filename = sanitizeDownloadFilename(req.query.filename, contentType);
      const token = crypto.randomUUID();
      const filePath = path.join(STAGED_DOWNLOADS_DIR, token);
      const now = Date.now();

      await fs.writeFile(filePath, rawBody);

      const entry: StagedDownloadEntry = {
        token,
        filePath,
        filename,
        contentType,
        size: rawBody.length,
        createdAt: now,
        expiresAt: now + STAGED_DOWNLOAD_TTL_MS,
      };
      stagedDownloads.set(token, entry);

      res.status(200).json({
        token,
        downloadUrl: `/api/downloads/${token}`,
        filename,
        contentType,
        size: entry.size,
        expiresAt: entry.expiresAt,
      });
    } catch (error) {
      console.error('Stage download error:', getErrorMessage(error));
      res.status(500).json({ error: 'Could not prepare file for download.' });
    }
  }
);

function setDownloadResponseHeaders(res: express.Response, entry: StagedDownloadEntry): void {
  const encodedName = encodeURIComponent(entry.filename).replace(/'/g, '%27');
  res.setHeader('Content-Type', entry.contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Length', String(entry.size));
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${entry.filename}"; filename*=UTF-8''${encodedName}`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
}

app.head('/api/downloads/:token', async (req, res) => {
  const token = String(req.params.token || '');
  if (!UUID_TOKEN_RE.test(token)) {
    res.status(400).end();
    return;
  }
  const entry = stagedDownloads.get(token);
  if (!entry || entry.expiresAt <= Date.now()) {
    await removeStagedDownload(token);
    res.status(404).end();
    return;
  }
  setDownloadResponseHeaders(res, entry);
  res.status(200).end();
});

app.get('/api/downloads/:token', async (req, res) => {
  const token = String(req.params.token || '');
  if (!UUID_TOKEN_RE.test(token)) {
    res.status(400).json({ error: 'Invalid download link.' });
    return;
  }
  const entry = stagedDownloads.get(token);
  if (!entry || entry.expiresAt <= Date.now()) {
    await removeStagedDownload(token);
    res.status(404).json({ error: 'Download link expired. Please click Download again.' });
    return;
  }

  try {
    await fs.access(entry.filePath);
  } catch {
    await removeStagedDownload(token);
    res.status(404).json({ error: 'Download file is no longer available.' });
    return;
  }

  setDownloadResponseHeaders(res, entry);

  const rangeHeader = req.headers.range;
  if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(entry.size - 1, Number(match[2])) : entry.size - 1;
      if (
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start >= 0 &&
        end >= start &&
        start < entry.size
      ) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${entry.size}`);
        res.setHeader('Content-Length', String(end - start + 1));
        const stream = createReadStream(entry.filePath, { start, end });
        stream.on('error', () => {
          if (!res.headersSent) {
            res.status(500).json({ error: 'Could not stream download file.' });
          } else {
            res.end();
          }
        });
        stream.pipe(res);
        return;
      }
      res.status(416);
      res.setHeader('Content-Range', `bytes */${entry.size}`);
      res.end();
      return;
    }
  }

  const stream = createReadStream(entry.filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Could not stream download file.' });
    } else {
      res.end();
    }
  });
  stream.pipe(res);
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
    console.log(`Reel Creator server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
