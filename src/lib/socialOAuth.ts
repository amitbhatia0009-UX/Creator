export type SocialOAuthProvider =
  | 'facebook'
  | 'mojo'
  | 'instagram'
  | 'linkedin'
  | 'tiktok'
  | 'snapchat';

export const SOCIAL_OAUTH_PROVIDERS: readonly SocialOAuthProvider[] = [
  'facebook',
  'mojo',
  'instagram',
  'linkedin',
  'tiktok',
  'snapchat',
] as const;

export interface SocialAccountProfile {
  name: string;
  handle: string;
  avatarUrl?: string;
  profileUrl?: string;
}

export interface SocialProviderStatus {
  configured: boolean;
  connected: boolean;
  profile: SocialAccountProfile | null;
  missingSecrets: string[];
  developerPortalUrl?: string;
  scope?: string;
  supportsDirectOAuth?: boolean;
}

export type SocialAuthStatusMap = Record<SocialOAuthProvider, SocialProviderStatus>;

export const DEFAULT_SOCIAL_AUTH_STATUS: SocialAuthStatusMap = {
  facebook: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['FACEBOOK_CLIENT_ID', 'FACEBOOK_CLIENT_SECRET'],
    developerPortalUrl: 'https://developers.facebook.com/apps/',
    scope: 'pages_show_list,pages_read_engagement,pages_manage_posts',
    supportsDirectOAuth: true,
  },
  mojo: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['MOJO_CLIENT_ID', 'MOJO_CLIENT_SECRET', 'MOJO_AUTHORIZE_URL', 'MOJO_TOKEN_URL'],
    developerPortalUrl: 'https://mojapp.in/',
    scope: 'creator.profile video.publish',
    supportsDirectOAuth: false,
  },
  instagram: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['INSTAGRAM_CLIENT_ID', 'INSTAGRAM_CLIENT_SECRET'],
    developerPortalUrl: 'https://developers.facebook.com/apps/',
    scope: 'instagram_business_basic,instagram_business_content_publish',
    supportsDirectOAuth: true,
  },
  linkedin: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
    developerPortalUrl: 'https://www.linkedin.com/developers/apps',
    scope: 'openid profile w_member_social',
    supportsDirectOAuth: true,
  },
  tiktok: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['TIKTOK_CLIENT_ID', 'TIKTOK_CLIENT_SECRET'],
    developerPortalUrl: 'https://developers.tiktok.com/apps/',
    scope: 'user.info.basic,video.publish',
    supportsDirectOAuth: true,
  },
  snapchat: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['SNAPCHAT_CLIENT_ID', 'SNAPCHAT_CLIENT_SECRET'],
    developerPortalUrl: 'https://developers.snap.com/manage/',
    scope: 'snapchat-marketing-api',
    supportsDirectOAuth: true,
  },
};

export function isTrustedOAuthOrigin(origin: string): boolean {
  return typeof window !== 'undefined' && origin === window.location.origin;
}

export async function fetchSocialAuthStatus(): Promise<SocialAuthStatusMap> {
  const res = await fetch('/api/auth/status', { credentials: 'include' });
  if (!res.ok) {
    throw new Error('Could not check connected social accounts.');
  }
  const data = (await res.json()) as { providers?: Partial<SocialAuthStatusMap> };
  return {
    facebook: { ...DEFAULT_SOCIAL_AUTH_STATUS.facebook, ...(data.providers?.facebook || {}) },
    mojo: { ...DEFAULT_SOCIAL_AUTH_STATUS.mojo, ...(data.providers?.mojo || {}) },
    instagram: { ...DEFAULT_SOCIAL_AUTH_STATUS.instagram, ...(data.providers?.instagram || {}) },
    linkedin: { ...DEFAULT_SOCIAL_AUTH_STATUS.linkedin, ...(data.providers?.linkedin || {}) },
    tiktok: { ...DEFAULT_SOCIAL_AUTH_STATUS.tiktok, ...(data.providers?.tiktok || {}) },
    snapchat: { ...DEFAULT_SOCIAL_AUTH_STATUS.snapchat, ...(data.providers?.snapchat || {}) },
  };
}

export async function requestSocialAuthUrl(
  provider: SocialOAuthProvider
): Promise<{ url?: string; error?: string; setupRequired?: boolean; missingEnv?: string[] }> {
  const res = await fetch(`/api/auth/url?provider=${encodeURIComponent(provider)}`, {
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as {
    url?: string;
    error?: string;
    setupRequired?: boolean;
    missingEnv?: string[];
  };
  if (!res.ok) {
    return {
      error: data.error || `Could not start ${provider} sign-in.`,
      setupRequired: Boolean(data.setupRequired),
      missingEnv: data.missingEnv,
    };
  }
  return { url: data.url };
}

export async function disconnectSocialProvider(provider: SocialOAuthProvider): Promise<void> {
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Could not disconnect ${provider}.`);
  }
}

export async function resetServerPlatformSessions(): Promise<void> {
  const res = await fetch('/api/platforms/reset', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not reset platform connections.');
  }
}

export interface PlatformUploadResultItem {
  platform: string;
  connected: boolean;
  status: 'ready_for_upload' | 'needs_connection' | 'manual_export_required' | 'error';
  message: string;
}

export async function requestApprovedReelUploadCheck(payload: {
  reelId: string;
  title: string;
  description: string;
  platforms: string[];
  approvalGranted: boolean;
  scheduledDate?: string;
  scheduledTime?: string;
}): Promise<{ ok: boolean; results: PlatformUploadResultItem[]; error?: string }> {
  const res = await fetch('/api/platforms/upload-reel', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    results?: PlatformUploadResultItem[];
    error?: string;
  };
  if (!res.ok) {
    return {
      ok: false,
      results: [],
      error: data.error || 'Upload check failed.',
    };
  }
  return {
    ok: Boolean(data.ok),
    results: Array.isArray(data.results) ? data.results : [],
  };
}
