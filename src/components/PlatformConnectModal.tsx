import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PLATFORM_META, type SocialPlatform } from '../types';
import type { PlatformCredentialStatus } from '../lib/platformConfigApi';

interface PlatformConnectModalProps {
  open: boolean;
  platform: SocialPlatform | null;
  credential: PlatformCredentialStatus | null;
  callbackUrl: string;
  portalName: string;
  portalUrl: string;
  isYouTube?: boolean;
  isConnected?: boolean;
  isConnecting?: boolean;
  onClose: () => void;
  onSaveCredentials: (payload: {
    provider: SocialPlatform;
    clientId: string;
    clientSecret?: string;
    authorizeUrl?: string;
    tokenUrl?: string;
    scope?: string;
  }) => Promise<void>;
  onResetOverride: (provider: SocialPlatform) => Promise<void>;
  onStartOAuth: (provider: SocialPlatform) => Promise<void> | void;
}

export function PlatformConnectModal({
  open,
  platform,
  credential,
  callbackUrl,
  portalName,
  portalUrl,
  isYouTube = false,
  isConnected = false,
  isConnecting = false,
  onClose,
  onSaveCredentials,
  onResetOverride,
  onStartOAuth,
}: PlatformConnectModalProps) {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [authorizeUrl, setAuthorizeUrl] = useState('');
  const [tokenUrl, setTokenUrl] = useState('');
  const [scope, setScope] = useState('');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !credential) return;
    setClientId('');
    setClientSecret('');
    setShowSecret(false);
    setAuthorizeUrl(credential.authorizeUrl || '');
    setTokenUrl(credential.tokenUrl || '');
    setScope(credential.scope || '');
    setError('');
    setSavedNotice('');
  }, [open, credential?.provider]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !platform) return null;
  const meta = PLATFORM_META[platform];
  const effectiveCallback = isYouTube ? callbackUrl.replace(/\/auth\/callback\/?$/, '') : callbackUrl;

  const envSnippet = credential
    ? [
        `${credential.idEnv}=""`,
        `${credential.secretEnv}=""`,
        ...(credential.authUrlEnv ? [`${credential.authUrlEnv}="${authorizeUrl || ''}"`] : []),
        ...(credential.tokenUrlEnv ? [`${credential.tokenUrlEnv}="${tokenUrl || ''}"`] : []),
      ].join('\n')
    : '';

  const copyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice('');
    setSaving(true);
    try {
      await onSaveCredentials({
        provider: platform,
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim() || undefined,
        authorizeUrl: authorizeUrl.trim() || undefined,
        tokenUrl: tokenUrl.trim() || undefined,
        scope: scope.trim() || undefined,
      });
      setClientSecret('');
      setClientId('');
      setSavedNotice('Credentials saved securely on the server for this session.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save credentials.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setError('');
    setSavedNotice('');
    setResetting(true);
    try {
      await onResetOverride(platform);
      setSavedNotice('Cleared custom overrides. Server environment variables will be used.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset overrides.');
    } finally {
      setResetting(false);
    }
  };

  const readyToConnect =
    isYouTube ||
    Boolean(
      credential?.hasClientId &&
        credential?.hasClientSecret &&
        (credential.tokenUrl || tokenUrl.trim())
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Connect and configure ${meta.label}`}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto studio-scroll rounded-2xl bg-white border border-slate-200 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600 shrink-0" />
              Connect {meta.label}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Enter your app&apos;s OAuth credentials to authorize approved reel uploads. Secrets stay server-side only.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connect dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Step 1: Developer portal & Redirect URI */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">1. Register Redirect URI</span>
              <a
                href={portalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Open {portalName}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 truncate px-2.5 py-2 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-800">
                {effectiveCallback}
              </code>
              <button
                type="button"
                onClick={() => copyText('modal_cb', effectiveCallback)}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
              >
                {copiedKey === 'modal_cb' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'modal_cb' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Step 2: Credential inputs */}
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                2. OAuth Environment Credentials
              </span>
              {credential && (
                <span className="text-[11px] text-slate-500">
                  Source:{' '}
                  <strong className="text-slate-800">
                    {credential.source === 'settings'
                      ? 'Custom override'
                      : credential.source === 'env'
                        ? 'Server .env'
                        : 'Not set'}
                  </strong>
                </span>
              )}
            </div>

            {isYouTube && (
              <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-[11px] text-blue-900">
                YouTube Shorts already works out-of-the-box with Google Sign-In below. Only add custom credentials if you use your own Google Cloud OAuth client.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-700">
                  Client ID{' '}
                  {credential?.hasClientId && (
                    <span className="text-emerald-700 font-normal">({credential.clientIdPreview})</span>
                  )}
                </span>
                <input
                  type="text"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder={credential?.hasClientId ? 'Leave blank to keep saved ID' : credential?.idEnv || 'Client ID'}
                  className="mt-1 w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-slate-700">
                  Client Secret{' '}
                  {credential?.hasClientSecret && (
                    <span className="text-emerald-700 font-normal">(Saved)</span>
                  )}
                </span>
                <div className="relative mt-1">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder={
                      credential?.hasClientSecret
                        ? 'Saved — leave blank to keep'
                        : credential?.secretEnv || 'Client Secret'
                    }
                    className="w-full pl-3 pr-9 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                  <button
                    type="button"
                    aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                    onClick={() => setShowSecret((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </label>
            </div>

            {!isYouTube && (
              <>
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Token URL <span className="text-slate-400 font-normal">(HTTPS endpoint)</span>
                  </span>
                  <input
                    type="url"
                    value={tokenUrl}
                    onChange={(e) => setTokenUrl(e.target.value)}
                    placeholder="https://provider.example.com/oauth/token"
                    className="mt-1 w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Authorization URL <span className="text-slate-400 font-normal">(Optional override)</span>
                  </span>
                  <input
                    type="url"
                    value={authorizeUrl}
                    onChange={(e) => setAuthorizeUrl(e.target.value)}
                    placeholder="https://provider.example.com/oauth/authorize"
                    className="mt-1 w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-700">OAuth Scopes</span>
                  <input
                    type="text"
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                    placeholder="Space or comma separated scopes"
                    className="mt-1 w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </label>
              </>
            )}

            {error && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
            {savedNotice && (
              <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {savedNotice}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save credentials
                </button>
                {credential?.source === 'settings' && (
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => void handleReset()}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset to .env
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={isConnecting || (!readyToConnect && !isConnected)}
                onClick={() => void onStartOAuth(platform)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {isConnecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                {isConnected ? `Reconnect ${meta.short}` : `Connect ${meta.label}`}
              </button>
            </div>
          </form>

          {/* Step 3: Copyable .env snippet for permanent persistence */}
          {credential && (
            <div className="rounded-xl bg-slate-900 text-slate-100 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-200">
                  3. Permanent setup (.env / Settings &gt; Secrets)
                </span>
                <button
                  type="button"
                  onClick={() => copyText('env_snip', envSnippet)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-white cursor-pointer"
                >
                  {copiedKey === 'env_snip' ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === 'env_snip' ? 'Copied' : 'Copy snippet'}
                </button>
              </div>
              <pre className="text-[10.5px] font-mono text-emerald-300 overflow-x-auto leading-relaxed">
                {envSnippet}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
