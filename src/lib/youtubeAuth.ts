import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { auth } from './firebase';

export const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
] as const;

export interface YouTubeChannelInfo {
  id: string;
  title: string;
  customUrl: string;
  thumbnailUrl: string;
  subscriberCount: string;
  videoCount: string;
  channelUrl: string;
}

export type YouTubePrivacyStatus = 'private' | 'unlisted' | 'public';

export interface YouTubeUploadResult {
  videoId: string;
  url: string;
}

// In-memory token cache only (never persisted in localStorage or sessionStorage)
let cachedYouTubeAccessToken: string | null = null;
let listenerInitialized = false;

function ensureAuthClearListener() {
  if (listenerInitialized) return;
  listenerInitialized = true;
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedYouTubeAccessToken = null;
    }
  });
}

export function getYouTubeAccessToken(): string | null {
  ensureAuthClearListener();
  return cachedYouTubeAccessToken;
}

export function clearYouTubeAccessToken(): void {
  cachedYouTubeAccessToken = null;
}

function buildYouTubeProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of YOUTUBE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'consent select_account',
  });
  return provider;
}

function formatCompactCount(raw: string | undefined): string {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(num));
}

export async function fetchMyYouTubeChannel(accessToken: string): Promise<YouTubeChannelInfo> {
  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    }
  );

  if (res.status === 401) {
    cachedYouTubeAccessToken = null;
    throw new Error('Your YouTube session expired. Please reconnect your YouTube channel.');
  }

  if (!res.ok) {
    let reason = '';
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      reason = errBody.error?.message || '';
    } catch {
      reason = '';
    }
    throw new Error(
      reason || `Could not load YouTube channel details (status ${res.status}).`
    );
  }

  const data = (await res.json()) as {
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      statistics?: {
        subscriberCount?: string;
        videoCount?: string;
      };
    }>;
  };

  const item = data.items?.[0];
  if (!item?.id) {
    throw new Error(
      'No YouTube channel was found on this Google account. Create a channel on YouTube and try connecting again.'
    );
  }

  const customUrl = item.snippet?.customUrl || '';
  const channelUrl = customUrl
    ? `https://www.youtube.com/${customUrl.startsWith('@') ? customUrl : `@${customUrl}`}`
    : `https://www.youtube.com/channel/${item.id}`;

  return {
    id: item.id,
    title: item.snippet?.title || 'YouTube Channel',
    customUrl: customUrl
      ? customUrl.startsWith('@')
        ? customUrl
        : `@${customUrl}`
      : '',
    thumbnailUrl:
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url ||
      item.snippet?.thumbnails?.high?.url ||
      '',
    subscriberCount: formatCompactCount(item.statistics?.subscriberCount),
    videoCount: formatCompactCount(item.statistics?.videoCount),
    channelUrl,
  };
}

/**
 * Opens Google sign-in with YouTube channel access, caches the token in memory only,
 * and returns the signed-in Firebase user plus verified YouTube channel metadata.
 */
export function formatYouTubeAuthError(error: unknown): string {
  const errObj = error as { code?: string; message?: string } | null;
  const code = String(errObj?.code || '').toLowerCase();
  const msg = String(errObj?.message || (error instanceof Error ? error.message : ''));
  const combined = `${code} ${msg}`.toLowerCase();

  if (
    combined.includes('access_denied') ||
    combined.includes('has not completed the google verification') ||
    combined.includes('verification process')
  ) {
    return 'Google blocked access (Error 403: access_denied) because the OAuth app is in Testing mode. Add your Google email under Test users in Google Cloud Console, then click Connect YouTube again.';
  }
  if (combined.includes('popup-closed-by-user')) {
    return 'YouTube sign-in popup was closed. If Google showed "Error 403: access_denied", add your email under Test users in Google Cloud Console below and retry.';
  }
  if (combined.includes('unauthorized-domain')) {
    return 'This app domain is not authorized in Firebase Authentication. Add it under Authorized domains in Firebase Console.';
  }
  if (combined.includes('popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
  }
  if (combined.includes('youtube data api v3 has not been used') || combined.includes('accessnotconfigured')) {
    return 'YouTube Data API v3 is not enabled on this Google Cloud project. Enable it in APIs & Services → Library and retry.';
  }
  return msg || 'Could not connect YouTube channel.';
}

export async function connectYouTubeChannel(): Promise<{
  user: User;
  accessToken: string;
  channel: YouTubeChannelInfo;
}> {
  ensureAuthClearListener();
  const provider = buildYouTubeProvider();
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      throw new Error('Google sign-in completed, but no YouTube access token was returned. Please try again.');
    }

    cachedYouTubeAccessToken = accessToken;
    const channel = await fetchMyYouTubeChannel(accessToken);
    return { user: result.user, accessToken, channel };
  } catch (error) {
    throw new Error(formatYouTubeAuthError(error));
  }
}

/**
 * Uploads a rendered MP4 video to the user's connected YouTube channel as a YouTube Short
 * using YouTube Data API v3 resumable upload.
 */
export async function uploadYouTubeShort(params: {
  videoBlob: Blob;
  title: string;
  description: string;
  privacyStatus: YouTubePrivacyStatus;
  accessToken?: string;
}): Promise<YouTubeUploadResult> {
  const token = params.accessToken || getYouTubeAccessToken();
  if (!token) {
    throw new Error('Please connect your YouTube channel before uploading Shorts.');
  }

  const trimmedTitle = params.title.trim().slice(0, 90) || 'Reel Creator Short';
  const finalTitle = /#shorts\b/i.test(trimmedTitle)
    ? trimmedTitle
    : `${trimmedTitle} #Shorts`.slice(0, 100);
  const baseDesc = params.description.trim();
  const finalDescription = /#shorts\b/i.test(baseDesc)
    ? baseDesc.slice(0, 4900)
    : `${baseDesc ? `${baseDesc}\n\n` : ''}#Shorts`.slice(0, 4900);

  const metadata = {
    snippet: {
      title: finalTitle,
      description: finalDescription,
      tags: ['Shorts'],
      categoryId: '22',
    },
    status: {
      privacyStatus: params.privacyStatus,
      selfDeclaredMadeForKids: false,
    },
  };

  const contentType = params.videoBlob.type && params.videoBlob.type.startsWith('video/')
    ? params.videoBlob.type
    : 'video/mp4';

  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': contentType,
        'X-Upload-Content-Length': String(params.videoBlob.size),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (initRes.status === 401) {
    cachedYouTubeAccessToken = null;
    throw new Error('Your YouTube session expired. Please reconnect your YouTube channel and try again.');
  }

  if (!initRes.ok) {
    let reason = '';
    try {
      const errBody = (await initRes.json()) as { error?: { message?: string } };
      reason = errBody.error?.message || '';
    } catch {
      reason = '';
    }
    throw new Error(reason || `Could not start YouTube upload (status ${initRes.status}).`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('YouTube did not return an upload session URL.');
  }

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
    },
    body: params.videoBlob,
  });

  if (putRes.status === 401) {
    cachedYouTubeAccessToken = null;
    throw new Error('Your YouTube session expired during upload. Please reconnect and retry.');
  }

  if (!putRes.ok) {
    let reason = '';
    try {
      const errBody = (await putRes.json()) as { error?: { message?: string } };
      reason = errBody.error?.message || '';
    } catch {
      reason = '';
    }
    throw new Error(reason || `YouTube video upload failed (status ${putRes.status}).`);
  }

  const uploaded = (await putRes.json()) as { id?: string };
  if (!uploaded.id) {
    throw new Error('Upload completed, but YouTube did not return a video ID.');
  }

  return {
    videoId: uploaded.id,
    url: `https://www.youtube.com/shorts/${uploaded.id}`,
  };
}
