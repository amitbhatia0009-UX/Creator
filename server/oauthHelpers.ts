import crypto from 'node:crypto';

export type SocialOAuthProvider =
  | 'facebook'
  | 'mojo'
  | 'instagram'
  | 'linkedin'
  | 'tiktok'
  | 'snapchat';

export const ALLOWED_SOCIAL_PROVIDERS: readonly SocialOAuthProvider[] = [
  'facebook',
  'mojo',
  'instagram',
  'linkedin',
  'tiktok',
  'snapchat',
] as const;

export function isSocialOAuthProvider(value: unknown): value is SocialOAuthProvider {
  return (
    value === 'facebook' ||
    value === 'mojo' ||
    value === 'instagram' ||
    value === 'linkedin' ||
    value === 'tiktok' ||
    value === 'snapchat'
  );
}

export interface SocialProfile {
  name: string;
  handle: string;
  avatarUrl?: string;
  profileUrl?: string;
}

interface PendingStateEntry {
  provider: SocialOAuthProvider;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

interface ProviderTokenRecord {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  profile: SocialProfile;
}

interface SessionEntry {
  providers: Partial<Record<SocialOAuthProvider, ProviderTokenRecord>>;
  expiresAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

const globalStore = globalThis as typeof globalThis & {
  __cadenceOAuthPendingStates?: Map<string, PendingStateEntry>;
  __cadenceOAuthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__cadenceOAuthPendingStates ??= new Map());
const sessions = (globalStore.__cadenceOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function createOAuthState(
  provider: SocialOAuthProvider,
  codeVerifier?: string
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { provider: SocialOAuthProvider; codeVerifier?: string } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return null;
  }
  return { provider: entry.provider, codeVerifier: entry.codeVerifier };
}

function pruneSessions(now: number): void {
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
}

export function saveProviderSession(
  existingSessionId: string | undefined,
  provider: SocialOAuthProvider,
  record: ProviderTokenRecord
): string {
  const now = Date.now();
  pruneSessions(now);

  const sessionId =
    existingSessionId && sessions.has(existingSessionId)
      ? existingSessionId
      : crypto.randomBytes(32).toString('hex');

  const current = sessions.get(sessionId);
  const nextEntry: SessionEntry = {
    providers: {
      ...(current?.providers || {}),
      [provider]: record,
    },
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(sessionId, nextEntry);
  return sessionId;
}

export function getSessionProviders(
  sessionId: string | undefined
): Partial<Record<SocialOAuthProvider, SocialProfile>> {
  if (!sessionId) return {};
  const entry = sessions.get(sessionId);
  if (!entry) return {};
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return {};
  }
  const out: Partial<Record<SocialOAuthProvider, SocialProfile>> = {};
  for (const provider of ALLOWED_SOCIAL_PROVIDERS) {
    const rec = entry.providers[provider];
    if (rec && rec.accessToken) {
      out[provider] = rec.profile;
    }
  }
  return out;
}

export function getSessionProviderToken(
  sessionId: string | undefined,
  provider: SocialOAuthProvider
): ProviderTokenRecord | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  const rec = entry.providers[provider];
  if (!rec || !rec.accessToken) return null;
  if (rec.expiresAt && rec.expiresAt <= Date.now()) return null;
  return rec;
}

export function deleteProviderSession(
  sessionId: string | undefined,
  provider?: SocialOAuthProvider
): boolean {
  if (!sessionId) return true;
  if (!provider) {
    sessions.delete(sessionId);
    return true;
  }
  const entry = sessions.get(sessionId);
  if (!entry) return true;
  delete entry.providers[provider];
  if (Object.keys(entry.providers).length === 0) {
    sessions.delete(sessionId);
    return true;
  }
  return false;
}

export function renderOAuthCallbackHtml(
  success: boolean,
  provider?: SocialOAuthProvider,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: provider || '' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: provider || '',
        error: errorMessage || 'Authentication failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Account connected. This window will close automatically.'
    : 'Connection was not completed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>OAuth Callback</title></head>
  <body style="font-family: system-ui, -apple-system, sans-serif; padding: 32px; text-align: center; color: #0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
