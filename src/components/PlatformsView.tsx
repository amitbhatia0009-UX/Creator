import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { PLATFORM_META, type PlatformConnection, type SocialPlatform } from '../types';
import type { YouTubeChannelInfo } from '../lib/youtubeAuth';
import {
  DEFAULT_SOCIAL_AUTH_STATUS,
  disconnectSocialProvider,
  fetchSocialAuthStatus,
  isTrustedOAuthOrigin,
  requestSocialAuthUrl,
  type SocialAuthStatusMap,
  type SocialOAuthProvider,
} from '../lib/socialOAuth';

interface PlatformsViewProps {
  platforms: PlatformConnection[];
  onUpdatePlatform: (next: PlatformConnection) => Promise<void> | void;
  youtubeChannel: YouTubeChannelInfo | null;
  youtubeConnecting: boolean;
  youtubeError: string;
  onConnectYouTube: () => Promise<void> | void;
  onDisconnectYouTube: () => Promise<void> | void;
}

const PLATFORM_MONOGRAM: Record<SocialPlatform, { code: string; bg: string; fg: string }> = {
  instagram: { code: 'IG', bg: 'bg-slate-900', fg: 'text-white' },
  youtube: { code: 'YT', bg: 'bg-red-600', fg: 'text-white' },
  tiktok: { code: 'TT', bg: 'bg-slate-950', fg: 'text-white' },
  linkedin: { code: 'IN', bg: 'bg-blue-700', fg: 'text-white' },
};

const CONNECT_LABEL: Record<SocialOAuthProvider, string> = {
  instagram: 'Connect Instagram',
  linkedin: 'Connect LinkedIn',
  tiktok: 'Connect TikTok',
};

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

function isOAuthProvider(p: SocialPlatform): p is SocialOAuthProvider {
  return p === 'instagram' || p === 'linkedin' || p === 'tiktok';
}

export function PlatformsView({
  platforms,
  onUpdatePlatform,
  youtubeChannel,
  youtubeConnecting,
  youtubeError,
  onConnectYouTube,
  onDisconnectYouTube,
}: PlatformsViewProps) {
  const [socialStatus, setSocialStatus] = useState<SocialAuthStatusMap>(DEFAULT_SOCIAL_AUTH_STATUS);
  const [connectingProvider, setConnectingProvider] = useState<SocialOAuthProvider | null>(null);
  const [providerErrors, setProviderErrors] = useState<Partial<Record<SocialOAuthProvider, string>>>({});
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const refreshSocialStatus = async (syncHandles = false) => {
    try {
      const next = await fetchSocialAuthStatus();
      setSocialStatus(next);
      if (syncHandles) {
        for (const p of ['instagram', 'linkedin', 'tiktok'] as const) {
          const st = next[p];
          if (st.connected && st.profile?.handle) {
            const match = platforms.find((item) => item.platform === p);
            if (match && (!match.connected || match.handle !== st.profile.handle)) {
              void onUpdatePlatform({ ...match, connected: true, handle: st.profile.handle });
            }
          }
        }
      }
    } catch {
      // Leave current state intact on transient network failure
    }
  };

  useEffect(() => {
    void refreshSocialStatus(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as { type?: string; provider?: string; error?: string } | null;
      if (data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        const p = data.provider;
        setConnectingProvider(null);
        if (p === 'instagram' || p === 'linkedin' || p === 'tiktok') {
          setProviderErrors((prev) => ({ ...prev, [p]: '' }));
        }
        void refreshSocialStatus(true);
      } else if (data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        const p = data.provider;
        setConnectingProvider(null);
        if (p === 'instagram' || p === 'linkedin' || p === 'tiktok') {
          setProviderErrors((prev) => ({
            ...prev,
            [p]: data.error || `Could not connect ${PLATFORM_META[p].label}.`,
          }));
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platforms]);

  const handleConnectSocial = async (provider: SocialOAuthProvider) => {
    setProviderErrors((prev) => ({ ...prev, [provider]: '' }));
    setConnectingProvider(provider);
    try {
      const result = await requestSocialAuthUrl(provider);
      if (!result.url) {
        setConnectingProvider(null);
        setProviderErrors((prev) => ({
          ...prev,
          [provider]: result.error || `Could not start ${PLATFORM_META[provider].label} connection.`,
        }));
        return;
      }

      // Open the OAuth provider's URL directly in a popup (never inside the iframe or via a container redirect)
      const popup = window.open(result.url, `oauth_${provider}`, 'width=600,height=720');
      if (!popup) {
        setConnectingProvider(null);
        setProviderErrors((prev) => ({
          ...prev,
          [provider]: 'Please allow popups for this site to connect your account.',
        }));
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        // Re-check status in case a COOP header severed window.opener
        await refreshSocialStatus(true);
      }, 500);
    } catch (err) {
      setConnectingProvider(null);
      setProviderErrors((prev) => ({
        ...prev,
        [provider]: err instanceof Error ? err.message : 'Connection failed.',
      }));
    }
  };

  const handleDisconnectSocial = async (provider: SocialOAuthProvider) => {
    setConnectingProvider(provider);
    setProviderErrors((prev) => ({ ...prev, [provider]: '' }));
    try {
      await disconnectSocialProvider(provider);
      await refreshSocialStatus(false);
      const match = platforms.find((item) => item.platform === provider);
      if (match) {
        void onUpdatePlatform({ ...match, connected: false });
      }
    } catch (err) {
      setProviderErrors((prev) => ({
        ...prev,
        [provider]: err instanceof Error ? err.message : 'Could not disconnect account.',
      }));
    } finally {
      setConnectingProvider(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
          Platforms
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Connect YouTube, Instagram, LinkedIn, and TikTok accounts and configure defaults for each destination.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {platforms.map((conn) => {
          const meta = PLATFORM_META[conn.platform];
          const mono = PLATFORM_MONOGRAM[conn.platform];
          const isYouTube = conn.platform === 'youtube';
          const isYouTubeLive = isYouTube && Boolean(youtubeChannel);
          const oauthProvider = isOAuthProvider(conn.platform) ? conn.platform : null;
          const social = oauthProvider ? socialStatus[oauthProvider] : null;
          const isSocialLive = Boolean(social?.connected && social.profile);
          const isSocialConnecting = oauthProvider !== null && connectingProvider === oauthProvider;
          const socialErr = oauthProvider ? providerErrors[oauthProvider] || '' : '';
          const isLive = isYouTubeLive || isSocialLive;

          return (
            <section
              key={conn.id}
              className={`bg-white border rounded-2xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-xs ${
                isLive ? 'border-emerald-200' : 'border-slate-200/90'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={`w-11 h-11 rounded-xl ${mono.bg} ${mono.fg} flex items-center justify-center text-sm font-bold tracking-tight shrink-0`}
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {mono.code}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">{meta.label}</h2>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {meta.aspectNote} ·{' '}
                      {isYouTube ? (
                        <span className={isYouTubeLive ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                          {isYouTubeLive ? 'Channel connected' : conn.connected ? 'Reconnect to publish' : 'Not connected'}
                        </span>
                      ) : (
                        <span className={isSocialLive ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                          {isSocialLive ? 'Connected' : social?.configured ? 'Ready to connect' : 'Not connected'}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {isYouTube ? (
                  isYouTubeLive ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={youtubeConnecting}
                        onClick={() => void onConnectYouTube()}
                        title="Switch or reconnect YouTube channel"
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${youtubeConnecting ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        disabled={youtubeConnecting}
                        onClick={() => void onDisconnectYouTube()}
                        className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        Disconnect
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={youtubeConnecting}
                      onClick={() => void onConnectYouTube()}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {youtubeConnecting ? (
                        <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                      ) : (
                        <GoogleMark />
                      )}
                      {youtubeConnecting ? 'Connecting...' : 'Connect YouTube'}
                    </button>
                  )
                ) : oauthProvider ? (
                  isSocialLive ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isSocialConnecting}
                        onClick={() => void handleConnectSocial(oauthProvider)}
                        title={`Reconnect ${meta.label}`}
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSocialConnecting ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        disabled={isSocialConnecting}
                        onClick={() => void handleDisconnectSocial(oauthProvider)}
                        className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        Disconnect
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isSocialConnecting}
                      onClick={() => void handleConnectSocial(oauthProvider)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {isSocialConnecting && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />}
                      {isSocialConnecting ? 'Connecting...' : CONNECT_LABEL[oauthProvider]}
                    </button>
                  )
                ) : null}
              </div>

              {/* Real connected YouTube channel panel */}
              {isYouTube && isYouTubeLive && youtubeChannel && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    {youtubeChannel.thumbnailUrl ? (
                      <img
                        src={youtubeChannel.thumbnailUrl}
                        alt={youtubeChannel.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover shrink-0 bg-slate-200 ring-1 ring-emerald-200"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center text-sm font-bold shrink-0">
                        {youtubeChannel.title[0]?.toUpperCase() || 'Y'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">{youtubeChannel.title}</span>
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {youtubeChannel.customUrl ? `${youtubeChannel.customUrl} · ` : ''}
                        {youtubeChannel.subscriberCount} subscribers · {youtubeChannel.videoCount} videos
                      </p>
                    </div>
                  </div>
                  <a
                    href={youtubeChannel.channelUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-900 whitespace-nowrap shrink-0"
                  >
                    Channel
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {/* Real connected Instagram / LinkedIn / TikTok profile panel */}
              {oauthProvider && isSocialLive && social?.profile && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    {social.profile.avatarUrl ? (
                      <img
                        src={social.profile.avatarUrl}
                        alt={social.profile.name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover shrink-0 bg-slate-200 ring-1 ring-emerald-200"
                      />
                    ) : (
                      <div className={`w-10 h-10 rounded-full ${mono.bg} ${mono.fg} flex items-center justify-center text-xs font-bold shrink-0`}>
                        {mono.code}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">{social.profile.name}</span>
                      </p>
                      <p className="text-xs text-slate-600 truncate">{social.profile.handle}</p>
                    </div>
                  </div>
                  {social.profile.profileUrl && (
                    <a
                      href={social.profile.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-900 whitespace-nowrap shrink-0"
                    >
                      Profile
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}

              {isYouTube && youtubeError && (
                <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{youtubeError}</span>
                </div>
              )}

              {oauthProvider && socialErr && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{socialErr}</span>
                </div>
              )}

              {isYouTube && !isYouTubeLive && !youtubeError && (
                <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200/70 rounded-xl px-3.5 py-2.5 leading-snug">
                  Connect your Google account with your YouTube channel to see real channel stats and upload Shorts directly from{' '}
                  <span className="font-semibold text-slate-700">Saved videos</span> after your approval.
                </p>
              )}

              {oauthProvider && !isSocialLive && !socialErr && (
                <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200/70 rounded-xl px-3.5 py-2.5 leading-snug">
                  {social?.configured ? (
                    <>Click <span className="font-semibold text-slate-700">{CONNECT_LABEL[oauthProvider]}</span> to sign in via popup and link your {meta.label} account.</>
                  ) : (
                    <>
                      To enable one-click OAuth for {meta.label}, add{' '}
                      <span className="font-mono text-[11px] text-slate-700">{social?.missingSecrets.join(', ')}</span>{' '}
                      in Settings &gt; Secrets. Meanwhile, download full MP4 files from{' '}
                      <span className="font-semibold text-slate-700">Saved videos</span>.
                    </>
                  )}
                </p>
              )}

              <div className="grid grid-cols-1 gap-4">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Account handle</span>
                  <input
                    type="text"
                    value={conn.handle}
                    onChange={(e) =>
                      void onUpdatePlatform({ ...conn, handle: e.target.value.slice(0, 80) })
                    }
                    className="mt-1.5 w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white text-slate-900 transition-colors"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Default hashtags</span>
                  <input
                    type="text"
                    value={conn.defaultHashtags}
                    onChange={(e) =>
                      void onUpdatePlatform({
                        ...conn,
                        defaultHashtags: e.target.value.slice(0, 280),
                      })
                    }
                    className="mt-1.5 w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white text-slate-900 transition-colors"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-100">
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Require manual approval before upload
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Reels stay in the Approvals queue until explicitly cleared
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={conn.requireApproval}
                  aria-label="Require manual approval before upload"
                  onClick={() =>
                    void onUpdatePlatform({ ...conn, requireApproval: !conn.requireApproval })
                  }
                  className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                    conn.requireApproval ? 'bg-blue-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                      conn.requireApproval ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
