import type { SocialPlatform } from '../types';

export interface PlatformCredentialStatus {
  provider: SocialPlatform;
  label: string;
  clientIdPreview: string;
  hasClientId: boolean;
  hasClientSecret: boolean;
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
  source: 'settings' | 'env' | 'none';
  idEnv: string;
  secretEnv: string;
  authUrlEnv?: string;
  tokenUrlEnv?: string;
  redirectUri: string;
}

export interface SavePlatformCredentialPayload {
  provider: SocialPlatform;
  clientId?: string;
  clientSecret?: string;
  authorizeUrl?: string;
  tokenUrl?: string;
  scope?: string;
}

export async function fetchPlatformCredentials(): Promise<PlatformCredentialStatus[]> {
  const res = await fetch('/api/platforms/credentials', { credentials: 'include' });
  if (!res.ok) {
    throw new Error('Could not load platform configuration.');
  }
  const data = (await res.json()) as { credentials?: PlatformCredentialStatus[] };
  return Array.isArray(data.credentials) ? data.credentials : [];
}

export async function savePlatformCredential(
  payload: SavePlatformCredentialPayload
): Promise<PlatformCredentialStatus> {
  const res = await fetch('/api/platforms/credentials', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<PlatformCredentialStatus> & {
    ok?: boolean;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Could not save platform credentials.');
  }
  return data as PlatformCredentialStatus;
}

export async function clearPlatformCredentialOverride(provider: SocialPlatform): Promise<void> {
  const res = await fetch(`/api/platforms/credentials/${encodeURIComponent(provider)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Could not reset credentials.');
  }
}
