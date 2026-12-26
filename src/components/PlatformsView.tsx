import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  PLATFORM_META,
  STATUS_META,
  type PlatformConnection,
  type ReelRecord,
  type SocialPlatform,
} from '../types';
import { ALL_SOCIAL_PLATFORMS, formatTimecode } from '../lib/validation';
import type { YouTubeChannelInfo } from '../lib/youtubeAuth';
import {
  DEFAULT_SOCIAL_AUTH_STATUS,
  SOCIAL_OAUTH_PROVIDERS,
  disconnectSocialProvider,
  fetchSocialAuthStatus,
  isTrustedOAuthOrigin,
  requestApprovedReelUploadCheck,
  requestSocialAuthUrl,
  resetServerPlatformSessions,
  type PlatformUploadResultItem,
  type SocialAuthStatusMap,
  type SocialOAuthProvider,
} from '../lib/socialOAuth';
import {
  clearPlatformCredentialOverride,
  fetchPlatformCredentials,
  savePlatformCredential,
  type PlatformCredentialStatus,
} from '../lib/platformConfigApi';
import { PlatformConnectModal } from './PlatformConnectModal';
import firebaseConfig from '../../firebase-applet-config.json';

interface PlatformsViewProps {
  platforms: PlatformConnection[];
  reels: ReelRecord[];
  onUpdatePlatform: (next: PlatformConnection) => Promise<void> | void;
  onResetPlatforms: () => Promise<void> | void;
  onEnforceApprovalAll: () => Promise<void> | void;
  onUpdateReelSchedule: (
    reelId: string,
    date: string,
    time: string,
    platforms: SocialPlatform[]
  ) => Promise<void> | void;
  onOpenApprovals: (reelId: string) => void;
  onOpenCalendar: () => void;
  youtubeChannel: YouTubeChannelInfo | null;
  youtubeConnecting: boolean;
  youtubeError: string;
  userEmail?: string;
  onConnectYouTube: () => Promise<void> | void;
  onDisconnectYouTube: () => Promise<void> | void;
}

const PLATFORM_MONOGRAM: Record<SocialPlatform, { code: string; bg: string; fg: string }> = {
  facebook: { code: 'FB', bg: 'bg-blue-600', fg: 'text-white' },
  mojo: { code: 'MJ', bg: 'bg-orange-500', fg: 'text-white' },
  instagram: { code: 'IG', bg: 'bg-slate-900', fg: 'text-white' },
  youtube: { code: 'YT', bg: 'bg-red-600', fg: 'text-white' },
  tiktok: { code: 'TT', bg: 'bg-slate-950', fg: 'text-white' },
  linkedin: { code: 'LI', bg: 'bg-blue-700', fg: 'text-white' },
  snapchat: { code: 'SC', bg: 'bg-amber-400', fg: 'text-slate-950' },
};

const CONNECT_LABEL: Record<SocialOAuthProvider, string> = {
  facebook: 'Connect Facebook',
  mojo: 'Connect Mojo',
  instagram: 'Connect Instagram',
  linkedin: 'Connect LinkedIn',
  tiktok: 'Connect TikTok',
  snapchat: 'Connect Snapchat',
};

const PLATFORM_SETUP_INFO: Record<
  SocialPlatform,
  {
    portalName: string;
    portalUrl: string;
    envVars: string[];
    scopes: string;
    note: string;
  }
> = {
  facebook: {
    portalName: 'Meta for Developers',
    portalUrl: 'https://developers.facebook.com/apps/',
    envVars: ['FACEBOOK_CLIENT_ID', 'FACEBOOK_CLIENT_SECRET'],
    scopes: 'pages_show_list, pages_read_engagement, pages_manage_posts',
    note: 'Create a Business app, enable Facebook Login, and link your Facebook Page for Reels publishing.',
  },
  mojo: {
    portalName: 'Mojo / Moj Creator',
    portalUrl: 'https://mojapp.in/',
    envVars: ['MOJO_CLIENT_ID', 'MOJO_CLIENT_SECRET', 'MOJO_AUTHORIZE_URL', 'MOJO_TOKEN_URL'],
    scopes: 'creator.profile, video.publish',
    note: 'Add your Mojo partner OAuth URLs and keys in Settings > Secrets for direct linking, or export finished 9:16 MP4 files from Saved videos to upload in the Moj app.',
  },
  instagram: {
    portalName: 'Meta for Developers',
    portalUrl: 'https://developers.facebook.com/apps/',
    envVars: ['INSTAGRAM_CLIENT_ID', 'INSTAGRAM_CLIENT_SECRET'],
    scopes: 'instagram_business_basic, instagram_business_content_publish',
    note: 'Requires an Instagram Business or Creator account linked in Meta App Dashboard.',
  },
  youtube: {
    portalName: 'Google Cloud Console',
    portalUrl: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
    envVars: ['Firebase Google Sign-In (built in)'],
    scopes: 'https://www.googleapis.com/auth/youtube.upload',
    note: 'Uses Google popup sign-in directly—no extra secrets needed. Make sure YouTube Data API v3 is enabled.',
  },
  tiktok: {
    portalName: 'TikTok for Developers',
    portalUrl: 'https://developers.tiktok.com/apps/',
    envVars: ['TIKTOK_CLIENT_ID', 'TIKTOK_CLIENT_SECRET'],
    scopes: 'user.info.basic, video.publish',
    note: 'Enable Login Kit and Content Posting API with PKCE in your TikTok app settings.',
  },
  linkedin: {
    portalName: 'LinkedIn Developers',
    portalUrl: 'https://www.linkedin.com/developers/apps',
    envVars: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
    scopes: 'openid, profile, w_member_social',
    note: 'Enable "Sign In with LinkedIn using OpenID Connect" and "Share on LinkedIn".',
  },
  snapchat: {
    portalName: 'Snap Kit / Developer Portal',
    portalUrl: 'https://developers.snap.com/manage/',
    envVars: ['SNAPCHAT_CLIENT_ID', 'SNAPCHAT_CLIENT_SECRET'],
    scopes: 'snapchat-marketing-api',
    note: 'Register your OAuth redirect URI in Snap Developer Portal. Public Spotlight uploads require Snap Creator API access.',
  },
};

const PLATFORM_UPLOAD_URLS: Record<SocialPlatform, { label: string; url: string }> = {
  facebook: { label: 'Meta Business Suite', url: 'https://business.facebook.com/latest/reels_composer' },
  mojo: { label: 'Moj Creator', url: 'https://mojapp.in/' },
  instagram: { label: 'Instagram', url: 'https://www.instagram.com/' },
  youtube: { label: 'YouTube Studio', url: 'https://studio.youtube.com/' },
  tiktok: { label: 'TikTok Upload', url: 'https://www.tiktok.com/upload' },
  linkedin: { label: 'LinkedIn', url: 'https://www.linkedin.com/feed/' },
  snapchat: { label: 'Snapchat', url: 'https://my.snapchat.com/' },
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
  return p !== 'youtube';
}

function getScheduleState(reel: ReelRecord): {
  label: string;
  tone: string;
  isDue: boolean;
} {
  if (reel.status === 'draft') {
    return { label: 'Draft — Needs approval', tone: 'text-slate-600 bg-slate-100', isDue: false };
  }
  if (reel.status === 'pending_approval' || !reel.approvalGranted) {
    return { label: 'Waiting for manual approval', tone: 'text-amber-800 bg-amber-50 border border-amber-200', isDue: false };
  }
  const scheduled = new Date(`${reel.scheduledDate}T${reel.scheduledTime || '12:00'}:00`);
  if (!Number.isNaN(scheduled.getTime()) && scheduled.getTime() <= Date.now()) {
    return { label: 'Approved · Due now', tone: 'text-emerald-800 bg-emerald-50 border border-emerald-200', isDue: true };
  }
  return { label: 'Approved · Scheduled', tone: 'text-blue-800 bg-blue-50 border border-blue-200', isDue: false };
}

export function PlatformsView({
  platforms,
  reels,
  onUpdatePlatform,
  onResetPlatforms,
  onEnforceApprovalAll,
  onUpdateReelSchedule,
  onOpenApprovals,
  onOpenCalendar,
  youtubeChannel,
  youtubeConnecting,
  youtubeError,
  userEmail,
  onConnectYouTube,
  onDisconnectYouTube,
}: PlatformsViewProps) {
  const [socialStatus, setSocialStatus] = useState<SocialAuthStatusMap>(DEFAULT_SOCIAL_AUTH_STATUS);
  const [connectingProvider, setConnectingProvider] = useState<SocialOAuthProvider | null>(null);
  const [providerErrors, setProviderErrors] = useState<Partial<Record<SocialOAuthProvider, string>>>({});
  const [openSetupGuide, setOpenSetupGuide] = useState(true);
  const [showAdminSetup, setShowAdminSetup] = useState(false);
  const [openCardSetup, setOpenCardSetup] = useState<Partial<Record<SocialPlatform, boolean>>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [queueFilter, setQueueFilter] = useState<'all' | 'approved' | 'pending_approval' | 'draft'>('all');
  const [checkingUploadId, setCheckingUploadId] = useState<string | null>(null);
  const [uploadResultsById, setUploadResultsById] = useState<Record<string, PlatformUploadResultItem[]>>({});
  const [uploadErrorById, setUploadErrorById] = useState<Record<string, string>>({});
  const [showYtFixGuide, setShowYtFixGuide] = useState(false);
  const [credentialList, setCredentialList] = useState<PlatformCredentialStatus[]>([]);
  const [configModalPlatform, setConfigModalPlatform] = useState<SocialPlatform | null>(null);
  const [quickUploadState, setQuickUploadState] = useState<{
    platform: SocialPlatform;
    reel: ReelRecord | null;
  } | null>(null);

  const credentialsByPlatform = useMemo(() => {
    const map = new Map<SocialPlatform, PlatformCredentialStatus>();
    for (const c of credentialList) map.set(c.provider, c);
    return map;
  }, [credentialList]);

  const firebaseProjectId = firebaseConfig.projectId || '';
  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const orderedPlatforms = useMemo(() => {
    const byKey = new Map(platforms.map((p) => [p.platform, p]));
    return ALL_SOCIAL_PLATFORMS.map((key) => byKey.get(key)).filter(
      (item): item is PlatformConnection => Boolean(item)
    );
  }, [platforms]);

  const stats = useMemo(() => {
    const connectedCount = orderedPlatforms.filter((p) => {
      if (p.platform === 'youtube') return Boolean(youtubeChannel);
      return Boolean(socialStatus[p.platform]?.connected);
    }).length;
    const approvalProtected = orderedPlatforms.filter((p) => p.requireApproval).length;
    const approvedScheduled = reels.filter((r) => r.status === 'approved' && r.approvalGranted).length;
    const pendingApproval = reels.filter((r) => r.status === 'pending_approval').length;
    return {
      total: orderedPlatforms.length,
      connectedCount,
      approvalProtected,
      approvedScheduled,
      pendingApproval,
    };
  }, [orderedPlatforms, reels, socialStatus, youtubeChannel]);

  const queueReels = useMemo(() => {
    return reels
      .filter((r) => r.status !== 'published')
      .filter((r) => queueFilter === 'all' || r.status === queueFilter)
      .sort((a, b) => `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(`${b.scheduledDate} ${b.scheduledTime}`));
  }, [reels, queueFilter]);

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const showBanner = (text: string, tone: 'ok' | 'err' = 'ok') => {
    setBannerMsg({ text, tone });
    window.setTimeout(() => setBannerMsg(null), 4000);
  };

  const refreshSocialStatus = async (syncHandles = false) => {
    try {
      const next = await fetchSocialAuthStatus();
      setSocialStatus(next);
      if (syncHandles) {
        for (const p of SOCIAL_OAUTH_PROVIDERS) {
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
      // Keep UI usable on transient network errors
    }
  };

  const refreshCredentials = async () => {
    try {
      const list = await fetchPlatformCredentials();
      setCredentialList(list);
    } catch {
      // Keep UI usable on transient errors
    }
  };

  useEffect(() => {
    void refreshSocialStatus(false);
    void refreshCredentials();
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
        setConnectingProvider(null);
        const p = data.provider as SocialOAuthProvider | undefined;
        if (p && SOCIAL_OAUTH_PROVIDERS.includes(p)) {
          setProviderErrors((prev) => ({ ...prev, [p]: '' }));
          showBanner(`${PLATFORM_META[p].label} connected.`);
        }
        void refreshSocialStatus(true);
      } else if (data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        const p = data.provider as SocialOAuthProvider | undefined;
        if (p && SOCIAL_OAUTH_PROVIDERS.includes(p)) {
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
        if (showAdminSetup) {
          setOpenCardSetup((prev) => ({ ...prev, [provider]: true }));
          setProviderErrors((prev) => ({
            ...prev,
            [provider]: result.error || `Admin setup required before connecting ${PLATFORM_META[provider].label}.`,
          }));
        } else {
          setQuickUploadState({
            platform: provider,
            reel: queueReels[0] ?? reels[0] ?? null,
          });
        }
        return;
      }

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
      showBanner(`Disconnected ${PLATFORM_META[provider].label}.`);
    } catch (err) {
      setProviderErrors((prev) => ({
        ...prev,
        [provider]: err instanceof Error ? err.message : 'Could not disconnect account.',
      }));
    } finally {
      setConnectingProvider(null);
    }
  };

  const handleConfirmReset = async () => {
    setIsResetting(true);
    try {
      await resetServerPlatformSessions().catch(() => {
        // Continue clearing workspace defaults even if session was already empty
      });
      await onDisconnectYouTube();
      await onResetPlatforms();
      setSocialStatus(DEFAULT_SOCIAL_AUTH_STATUS);
      setProviderErrors({});
      setUploadResultsById({});
      setUploadErrorById({});
      setConfirmReset(false);
      showBanner('All 7 platforms reset to clean defaults with manual approval enabled.');
    } catch (err) {
      showBanner(err instanceof Error ? err.message : 'Could not reset platforms.', 'err');
    } finally {
      setIsResetting(false);
    }
  };

  const handleToggleQueuePlatform = (reel: ReelRecord, platform: SocialPlatform) => {
    const exists = reel.platforms.includes(platform);
    const next = exists
      ? reel.platforms.filter((p) => p !== platform)
      : [...reel.platforms, platform].slice(0, 7);
    if (next.length === 0) return;
    void onUpdateReelSchedule(reel.id, reel.scheduledDate, reel.scheduledTime, next);
  };

  const handleCheckAndUpload = async (reel: ReelRecord) => {
    if (!reel.approvalGranted) {
      setUploadErrorById((prev) => ({
        ...prev,
        [reel.id]: 'Approve this reel manually in Approvals before uploading.',
      }));
      return;
    }
    setCheckingUploadId(reel.id);
    setUploadErrorById((prev) => ({ ...prev, [reel.id]: '' }));
    try {
      const resp = await requestApprovedReelUploadCheck({
        reelId: reel.id,
        title: reel.title,
        description: reel.description,
        platforms: reel.platforms,
        approvalGranted: reel.approvalGranted,
        scheduledDate: reel.scheduledDate,
        scheduledTime: reel.scheduledTime,
      });
      if (!resp.ok) {
        setUploadErrorById((prev) => ({
          ...prev,
          [reel.id]: resp.error || 'Could not verify upload status.',
        }));
      } else {
        setUploadResultsById((prev) => ({ ...prev, [reel.id]: resp.results }));
      }
    } catch (err) {
      setUploadErrorById((prev) => ({
        ...prev,
        [reel.id]: err instanceof Error ? err.message : 'Upload check failed.',
      }));
    } finally {
      setCheckingUploadId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
            Platforms
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Sign in directly with each platform&apos;s official login popup—no Client ID or Secret keys required for creators.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpenSetupGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-blue-600" />
            {openSetupGuide ? 'Hide help' : 'How it works'}
          </button>

          <button
            type="button"
            onClick={() => setShowAdminSetup((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
              showAdminSetup
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            {showAdminSetup ? 'Hide admin setup' : 'Admin setup'}
          </button>

          {stats.approvalProtected < stats.total && (
            <button
              type="button"
              onClick={() => {
                void onEnforceApprovalAll();
                showBanner('Manual approval enabled on all 7 platforms.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Require approval on all
            </button>
          )}

          {confirmReset ? (
            <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
              <span className="text-xs font-medium text-red-800">Reset all 7?</span>
              <button
                type="button"
                disabled={isResetting}
                onClick={() => void handleConfirmReset()}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer disabled:opacity-50"
              >
                {isResetting ? 'Resetting...' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-red-300 hover:text-red-700 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset platforms
            </button>
          )}
        </div>
      </div>

      {bannerMsg && (
        <div
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            bannerMsg.tone === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {bannerMsg.tone === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{bannerMsg.text}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/90 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Platforms</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">{stats.total}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">FB · MJ · IG · YT · TT · LI · SC</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Connected accounts</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {stats.connectedCount} / {stats.total}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Active OAuth links</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Manual approval</p>
          <p className={`text-2xl font-bold mt-1 font-mono tabular-nums ${stats.approvalProtected === stats.total ? 'text-emerald-700' : 'text-amber-600'}`}>
            {stats.approvalProtected} / {stats.total}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Approval gate enabled</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Upload queue</p>
          <p className="text-2xl font-bold text-blue-600 mt-1 font-mono tabular-nums">{stats.approvedScheduled}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{stats.pendingApproval} awaiting approval</p>
        </div>
      </div>

      {/* Friendly Creator Guide */}
      {openSetupGuide && !showAdminSetup && (
        <section className="bg-slate-900 text-slate-100 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Easy, safe social account connection for creators
              </h2>
              <p className="text-xs text-slate-300 mt-1 max-w-2xl">
                For your account safety, we never ask for your social media passwords inside this app. Instead, sign in directly on each platform&apos;s own official login window—no technical keys needed.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpenSetupGuide(false)}
              className="text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Collapse
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1.5">
              <p className="font-bold text-blue-300">1. Official sign-in popup</p>
              <p className="text-slate-300 leading-relaxed">
                Click <span className="font-semibold text-white">Connect</span> on any ready platform (such as YouTube) and log in with your regular email and password directly on that platform&apos;s official screen.
              </p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1.5">
              <p className="font-bold text-emerald-300">2. Manual approval first</p>
              <p className="text-slate-300 leading-relaxed">
                Nothing uploads automatically. Review and approve each reel in <span className="font-semibold text-white">Approvals</span> before scheduling or posting.
              </p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1.5">
              <p className="font-bold text-amber-300">3. Quick upload anytime</p>
              <p className="text-slate-300 leading-relaxed">
                If a platform isn&apos;t linked for direct posting yet, click <span className="font-semibold text-white">Quick upload</span> to copy your caption and hashtags and open the official upload page in one click.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Admin-only App Owner Setup Guide */}
      {showAdminSetup && (
        <section className="bg-slate-900 text-slate-100 rounded-2xl p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Admin setup — configure once for all users
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                Only the app owner does this once so everyday creators can sign in directly with a single click. Secrets stay strictly server-side.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAdminSetup(false)}
              className="text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Hide
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1.5">
              <p className="font-bold text-blue-300">1. Create a developer app</p>
              <p className="text-slate-300 leading-relaxed">
                Open the platform portal linked inside each card below (Meta for Facebook &amp; Instagram, TikTok, LinkedIn, Snap Kit, Mojo, or Google Cloud for YouTube).
              </p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1.5">
              <p className="font-bold text-blue-300">2. Register the callback URL</p>
              <p className="text-slate-300 leading-relaxed">
                Paste the exact OAuth redirect URL below into your app settings (add both your Development and Shared URLs).
              </p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1.5">
              <p className="font-bold text-blue-300">3. Add keys in Secrets</p>
              <p className="text-slate-300 leading-relaxed">
                Add each platform&apos;s <span className="font-mono text-white">CLIENT_ID</span> and{' '}
                <span className="font-mono text-white">CLIENT_SECRET</span> inside{' '}
                <span className="font-semibold text-white">Settings &gt; Secrets</span>, or use Configure keys on each card.
              </p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1.5">
              <p className="font-bold text-emerald-300">4. Creators sign in easily</p>
              <p className="text-slate-300 leading-relaxed">
                Once saved, regular users never see keys—they just click Connect and sign in with their own account on the official popup.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-semibold text-slate-300">OAuth Callback URL:</span>
            <code className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 font-mono text-[11px] text-emerald-300 break-all">
              {callbackUrl}
            </code>
            <button
              type="button"
              onClick={() => copyText('global_cb', callbackUrl)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
            >
              {copiedKey === 'global_cb' ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'global_cb' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </section>
      )}

      {/* Platform Cards Grid (All 7 Platforms) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {orderedPlatforms.map((conn) => {
          const meta = PLATFORM_META[conn.platform];
          const mono = PLATFORM_MONOGRAM[conn.platform];
          const setup = PLATFORM_SETUP_INFO[conn.platform];
          const isYouTube = conn.platform === 'youtube';
          const isYouTubeLive = isYouTube && Boolean(youtubeChannel);
          const oauthProvider = isOAuthProvider(conn.platform) ? conn.platform : null;
          const social = oauthProvider ? socialStatus[oauthProvider] : null;
          const isSocialLive = Boolean(social?.connected && social.profile);
          const isSocialConnecting = oauthProvider !== null && connectingProvider === oauthProvider;
          const socialErr = oauthProvider ? providerErrors[oauthProvider] || '' : '';
          const isLive = isYouTubeLive || isSocialLive;
          const isExpanded = Boolean(openCardSetup[conn.platform]);

          return (
            <section
              key={conn.id}
              className={`bg-white border rounded-2xl p-6 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-xs ${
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
                          {isYouTubeLive ? 'Connected' : 'Not connected'}
                        </span>
                      ) : (
                        <span className={isSocialLive ? 'text-emerald-700 font-semibold' : social?.configured ? 'text-blue-700 font-medium' : 'text-slate-500'}>
                          {isSocialLive ? 'Connected' : social?.configured ? 'One-click login ready' : 'Quick upload ready'}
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
                  ) : social?.configured || showAdminSetup ? (
                    <button
                      type="button"
                      disabled={isSocialConnecting}
                      onClick={() => void handleConnectSocial(oauthProvider)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {isSocialConnecting && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />}
                      {isSocialConnecting ? 'Connecting...' : CONNECT_LABEL[oauthProvider]}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setQuickUploadState({
                          platform: oauthProvider,
                          reel: queueReels[0] ?? reels[0] ?? null,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-blue-600" />
                      Quick upload
                    </button>
                  )
                ) : null}
              </div>

              {/* Connected YouTube channel */}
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

              {/* Connected OAuth profile */}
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
                <div className="space-y-2">
                  <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-snug">{youtubeError}</span>
                  </div>
                  {firebaseProjectId && (
                    <button
                      type="button"
                      onClick={() => setShowYtFixGuide((v) => !v)}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700 underline underline-offset-2 cursor-pointer"
                    >
                      {showYtFixGuide ? 'Hide Google 403 fix steps' : 'How to fix Google Error 403'}
                    </button>
                  )}
                </div>
              )}

              {isYouTube && showYtFixGuide && firebaseProjectId && (
                <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3.5 py-3 space-y-2 text-[11px] text-amber-950">
                  <p className="font-semibold">Fix Google Error 403: access_denied</p>
                  <ol className="list-decimal list-inside space-y-1 text-amber-900 leading-snug">
                    <li>
                      Open{' '}
                      <a
                        href={`https://console.cloud.google.com/auth/audience?project=${encodeURIComponent(firebaseProjectId)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold underline underline-offset-2"
                      >
                        Google Auth Audience
                      </a>{' '}
                      (<span className="font-mono">{firebaseProjectId}</span>).
                    </li>
                    <li>
                      Add your email{userEmail ? <> (<span className="font-mono">{userEmail}</span>)</> : null} under <strong>Test users</strong>.
                    </li>
                    <li>
                      Ensure{' '}
                      <a
                        href={`https://console.cloud.google.com/apis/library/youtube.googleapis.com?project=${encodeURIComponent(firebaseProjectId)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold underline underline-offset-2"
                      >
                        YouTube Data API v3
                      </a>{' '}
                      is enabled, then click Connect YouTube again.
                    </li>
                  </ol>
                </div>
              )}

              {oauthProvider && socialErr && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{socialErr}</span>
                </div>
              )}

              {/* Handle & hashtags */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Account handle</span>
                  <input
                    type="text"
                    value={conn.handle}
                    onChange={(e) =>
                      void onUpdatePlatform({ ...conn, handle: e.target.value.slice(0, 80) })
                    }
                    className="mt-1 w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white text-slate-900"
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
                    className="mt-1 w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white text-slate-900"
                  />
                </label>
              </div>

              {/* Manual approval gate toggle */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
                <div>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <ShieldCheck className={`w-4 h-4 ${conn.requireApproval ? 'text-emerald-600' : 'text-amber-500'}`} />
                    Require manual approval before upload
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    {conn.requireApproval
                      ? 'Protected: reels stay in Approvals until you sign off.'
                      : 'Warning: turn on to prevent unapproved uploads.'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={conn.requireApproval}
                  aria-label={`Require manual approval before upload for ${meta.label}`}
                  onClick={() =>
                    void onUpdatePlatform({ ...conn, requireApproval: !conn.requireApproval })
                  }
                  className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                    conn.requireApproval ? 'bg-emerald-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                      conn.requireApproval ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Creator-friendly footer OR Admin key configuration */}
              {showAdminSetup ? (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenCardSetup((prev) => ({ ...prev, [conn.platform]: !prev[conn.platform] }))
                    }
                    aria-expanded={isExpanded}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 py-1 cursor-pointer"
                  >
                    <span>Admin details</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfigModalPlatform(conn.platform)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-[11px] font-semibold text-slate-700 hover:text-blue-700 cursor-pointer transition-colors"
                  >
                    <KeyRound className="w-3 h-3" />
                    {credentialsByPlatform.get(conn.platform)?.hasClientId &&
                    credentialsByPlatform.get(conn.platform)?.hasClientSecret
                      ? 'Edit keys'
                      : 'Configure keys'}
                  </button>
                </div>
              ) : (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    {isLive
                      ? 'Ready for direct posting'
                      : isYouTube || social?.configured
                        ? 'Log in safely on the official popup'
                        : 'Copy caption & open official uploader'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickUploadState({
                        platform: conn.platform,
                        reel: queueReels[0] ?? reels[0] ?? null,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap cursor-pointer"
                  >
                    Upload helper
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              )}

              {showAdminSetup && isExpanded && (
                  <div className="mt-2.5 rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5 text-xs text-slate-700">
                    <p className="leading-relaxed">{setup.note}</p>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={setup.portalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
                      >
                        Open {setup.portalName}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div>
                      <span className="block text-[11px] font-semibold text-slate-600">
                        Required Secrets (Settings &gt; Secrets)
                      </span>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {setup.envVars.map((envName) => (
                          <code
                            key={envName}
                            className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10.5px] text-slate-800"
                          >
                            {envName}
                          </code>
                        ))}
                      </div>
                    </div>

                    {!isYouTube && (
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-600">
                          Redirect URI to register
                        </span>
                        <div className="flex items-center gap-1.5 mt-1">
                          <code className="flex-1 min-w-0 truncate px-2 py-1 rounded bg-white border border-slate-200 font-mono text-[10.5px] text-slate-700">
                            {callbackUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyText(conn.platform, callbackUrl)}
                            className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                            title="Copy callback URL"
                          >
                            {copiedKey === conn.platform ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-slate-500">
                      Scopes: <span className="font-mono text-slate-700">{setup.scopes}</span>
                    </p>
                  </div>
                )}
            </section>
          );
        })}
      </div>

      {/* Scheduled Upload Queue */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Schedule reels for upload</h2>
            <p className="text-xs text-slate-500 mt-1">
              Assign target platforms, date, and time. Only manually approved reels can be dispatched for upload.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'approved', label: 'Approved' },
                  { id: 'pending_approval', label: 'Pending' },
                  { id: 'draft', label: 'Drafts' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQueueFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    queueFilter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Open calendar
            </button>
          </div>
        </div>

        {queueReels.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
            No reels in this view yet. Create clips in Studio or adjust the filter above.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {queueReels.map((reel) => {
              const sched = getScheduleState(reel);
              const results = uploadResultsById[reel.id] || [];
              const errMsg = uploadErrorById[reel.id] || '';
              const isChecking = checkingUploadId === reel.id;
              return (
                <div key={reel.id} className="py-5 first:pt-1 last:pb-1 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-semibold ${STATUS_META[reel.status].textClass}`}>
                          {STATUS_META[reel.status].label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${sched.tone}`}>
                          {sched.label}
                        </span>
                        <span className="font-mono text-slate-400 tabular-nums">
                          {formatTimecode(reel.durationSec)}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 truncate">{reel.title}</h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="date"
                          value={reel.scheduledDate}
                          onChange={(e) =>
                            void onUpdateReelSchedule(
                              reel.id,
                              e.target.value,
                              reel.scheduledTime,
                              reel.platforms
                            )
                          }
                          className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="time"
                          value={reel.scheduledTime}
                          onChange={(e) =>
                            void onUpdateReelSchedule(
                              reel.id,
                              reel.scheduledDate,
                              e.target.value,
                              reel.platforms
                            )
                          }
                          className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                      </label>

                      {reel.approvalGranted && reel.status === 'approved' ? (
                        <button
                          type="button"
                          disabled={isChecking}
                          onClick={() => void handleCheckAndUpload(reel)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {isChecking ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          {isChecking ? 'Checking...' : 'Check & upload'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenApprovals(reel.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Review &amp; approve
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Platform destination toggles for all 7 platforms */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ALL_SOCIAL_PLATFORMS.map((p) => {
                      const active = reel.platforms.includes(p);
                      const isLive = p === 'youtube' ? Boolean(youtubeChannel) : Boolean(socialStatus[p]?.connected);
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => handleToggleQueuePlatform(reel, p)}
                          title={`${PLATFORM_META[p].label}${isLive ? ' (connected)' : ' (not connected)'}`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500' : 'bg-slate-300'}`}
                            aria-hidden="true"
                          />
                          {PLATFORM_META[p].short}
                        </button>
                      );
                    })}
                  </div>

                  {errMsg && (
                    <p className="text-xs font-medium text-red-700 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {errMsg}
                    </p>
                  )}

                  {results.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {results.map((item) => {
                        const label =
                          item.platform in PLATFORM_META
                            ? PLATFORM_META[item.platform as SocialPlatform].label
                            : item.platform;
                        return (
                          <div
                            key={item.platform}
                            className={`rounded-lg px-3 py-2 text-[11px] border ${
                              item.status === 'ready_for_upload'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                : item.status === 'manual_export_required'
                                  ? 'bg-blue-50 border-blue-200 text-blue-900'
                                  : 'bg-amber-50 border-amber-200 text-amber-900'
                            }`}
                          >
                            <span className="font-bold">{label}: </span>
                            {item.message}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Friendly Quick Upload Helper Modal for non-technical users */}
      {quickUploadState && (() => {
        const targetPlatform = quickUploadState.platform;
        const meta = PLATFORM_META[targetPlatform];
        const uploadSite = PLATFORM_UPLOAD_URLS[targetPlatform];
        const conn = platforms.find((p) => p.platform === targetPlatform);
        const reel = quickUploadState.reel;
        const captionWithTags = [
          reel?.description?.trim() || reel?.hook?.trim() || '',
          conn?.defaultHashtags?.trim() || '',
        ]
          .filter(Boolean)
          .join('\n\n');

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Quick upload to ${meta.label}`}
            onClick={() => setQuickUploadState(null)}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            >
              <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Post to {meta.label}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    For your account safety, we never ask for your {meta.label} password here. Copy your text below, open {uploadSite.label}, sign in directly there, and upload your saved reel video.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickUploadState(null)}
                  aria-label="Close upload helper"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                {reels.length > 0 && (
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">Choose reel</span>
                    <select
                      value={reel?.id || ''}
                      onChange={(e) => {
                        const found = reels.find((r) => r.id === e.target.value) ?? null;
                        setQuickUploadState({ platform: targetPlatform, reel: found });
                      }}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
                    >
                      {reels.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {reel && (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700">Title</span>
                        <button
                          type="button"
                          onClick={() => copyText('qu_title', reel.title)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          {copiedKey === 'qu_title' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'qu_title' ? 'Copied' : 'Copy title'}
                        </button>
                      </div>
                      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800">
                        {reel.title}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700">Caption &amp; hashtags</span>
                        <button
                          type="button"
                          onClick={() => copyText('qu_caption', captionWithTags)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          {copiedKey === 'qu_caption' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'qu_caption' ? 'Copied' : 'Copy caption'}
                        </button>
                      </div>
                      <div className="px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap max-h-36 overflow-y-auto studio-scroll">
                        {captionWithTags || 'No caption added yet.'}
                      </div>
                    </div>
                  </>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setQuickUploadState(null)}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Done
                  </button>
                  <a
                    href={uploadSite.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    Open {uploadSite.label}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <PlatformConnectModal
        open={configModalPlatform !== null}
        platform={configModalPlatform}
        credential={configModalPlatform ? credentialsByPlatform.get(configModalPlatform) ?? null : null}
        callbackUrl={callbackUrl}
        portalName={configModalPlatform ? PLATFORM_SETUP_INFO[configModalPlatform].portalName : ''}
        portalUrl={configModalPlatform ? PLATFORM_SETUP_INFO[configModalPlatform].portalUrl : ''}
        isYouTube={configModalPlatform === 'youtube'}
        isConnected={
          configModalPlatform === 'youtube'
            ? Boolean(youtubeChannel)
            : configModalPlatform
              ? Boolean(socialStatus[configModalPlatform]?.connected)
              : false
        }
        isConnecting={
          configModalPlatform === 'youtube'
            ? youtubeConnecting
            : configModalPlatform
              ? connectingProvider === configModalPlatform
              : false
        }
        onClose={() => setConfigModalPlatform(null)}
        onSaveCredentials={async (payload) => {
          const saved = await savePlatformCredential(payload);
          setCredentialList((prev) =>
            prev.some((item) => item.provider === saved.provider)
              ? prev.map((item) => (item.provider === saved.provider ? saved : item))
              : [...prev, saved]
          );
          await refreshSocialStatus(false);
          showBanner(`Saved ${PLATFORM_META[payload.provider].label} credentials on server.`);
        }}
        onResetOverride={async (provider) => {
          await clearPlatformCredentialOverride(provider);
          await refreshCredentials();
          await refreshSocialStatus(false);
          showBanner(`Reset ${PLATFORM_META[provider].label} credentials to server environment.`);
        }}
        onStartOAuth={async (provider) => {
          setConfigModalPlatform(null);
          if (provider === 'youtube') {
            await onConnectYouTube();
          } else {
            await handleConnectSocial(provider);
          }
        }}
      />
    </div>
  );
}
