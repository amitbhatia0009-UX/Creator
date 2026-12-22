export type SocialOAuthProvider = 'instagram' | 'linkedin' | 'tiktok';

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
}

export type SocialAuthStatusMap = Record<SocialOAuthProvider, SocialProviderStatus>;

export const DEFAULT_SOCIAL_AUTH_STATUS: SocialAuthStatusMap = {
  instagram: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['INSTAGRAM_CLIENT_ID', 'INSTAGRAM_CLIENT_SECRET'],
  },
  linkedin: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
  },
  tiktok: {
    configured: false,
    connected: false,
    profile: null,
    missingSecrets: ['TIKTOK_CLIENT_ID', 'TIKTOK_CLIENT_SECRET'],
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
    instagram: data.providers?.instagram ?? DEFAULT_SOCIAL_AUTH_STATUS.instagram,
    linkedin: data.providers?.linkedin ?? DEFAULT_SOCIAL_AUTH_STATUS.linkedin,
    tiktok: data.providers?.tiktok ?? DEFAULT_SOCIAL_AUTH_STATUS.tiktok,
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
