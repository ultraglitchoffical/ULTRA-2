// Unified Gmail OAuth 2.0 Mailbox Integration View (ultragltichsupport@gmail.com).
// Uses popup OAuth flow with strict origin/source validation (safe inside AI Studio iframe).

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, Mail, RefreshCw, Unplug } from 'lucide-react';
import { supportApi } from '../../../services/supportService';
import type { SupportEmailAccountPublic, SupportEmailSyncLog } from '../../../types/support';
import { formatDateTime } from './SupportCharts';

interface Props {
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const SupportEmailView: React.FC<Props> = ({ onNotify }) => {
  const [account, setAccount] = useState<SupportEmailAccountPublic | null>(null);
  const [redirectUri, setRedirectUri] = useState('');
  const [syncLogs, setSyncLogs] = useState<SupportEmailSyncLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [disconnectConfirm, setDisconnectConfirm] = useState(false);
  const popupRef = useRef<Window | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await supportApi.getGmailStatus();
      setAccount(res.account);
      setRedirectUri(res.redirectUri);
      setSyncLogs(res.syncLogs);
    } catch (err: any) {
      onNotify(err?.message || 'Unable to load Gmail connection status.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      if (event.data?.type === 'ULTRA_GMAIL_OAUTH_COMPLETE') {
        setConnecting(false);
        if (event.data.success) {
          onNotify(event.data.message || 'Gmail mailbox connected.', 'success');
        } else {
          onNotify(event.data.message || 'Gmail authorization failed.', 'error');
        }
        load();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleConnect = async () => {
    // Open synchronously inside the click handler to avoid popup blocking.
    const popup = window.open('about:blank', 'ultra_gmail_oauth', 'width=560,height=680');
    if (!popup) {
      onNotify('Popup was blocked by the browser. Please allow popups and try again.', 'error');
      return;
    }
    setConnecting(true);
    try {
      const { launchUrl } = await supportApi.startGmailOAuth();
      // The popup visits the API launch endpoint as a top-level page. That
      // endpoint sets the HttpOnly nonce cookie first-party, then redirects to Google.
      popup.location.href = launchUrl;
      popupRef.current = popup;
      const poll = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(poll);
          setConnecting(false);
          load();
        }
      }, 600);
    } catch (err: any) {
      setConnecting(false);
      onNotify(err?.message || 'Could not start Gmail OAuth flow.', 'error');
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const log = await supportApi.syncGmailNow();
      onNotify(
        `Sync complete: ${log.messagesImported} imported, ${log.ticketsCreated} created, ${log.duplicatesSkipped} duplicates skipped.`,
        'success'
      );
      await load();
    } catch (err: any) {
      onNotify(err?.message || 'Gmail sync failed.', 'error');
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await supportApi.disconnectGmail();
      setDisconnectConfirm(false);
      onNotify('Gmail mailbox disconnected and tokens revoked.', 'info');
      await load();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to disconnect mailbox.', 'error');
    }
  };

  const copyUri = () => {
    if (!redirectUri) return;
    navigator.clipboard.writeText(redirectUri);
    onNotify('OAuth redirect URI copied to clipboard.', 'info');
  };

  const isConnected = account?.status === 'connected';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white tracking-tight">Email & Gmail Integration</h2>
          <p className="text-xs text-slate-400">
            Dedicated OAuth 2.0 connection for the support mailbox. Strictly separate from Supabase Auth SMTP.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="p-2 rounded-lg border border-white/[0.08] bg-[#0F131A] text-slate-300 hover:text-white cursor-pointer"
          aria-label="Refresh Gmail status"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Mail className="w-5 h-5 text-slate-300 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white font-mono">
                {account?.emailAddress || 'ultragltichsupport@gmail.com'}
              </p>
              <p className="text-xs text-slate-400">
                Status:{' '}
                <span className={isConnected ? 'text-emerald-400 font-medium' : 'text-amber-300 font-medium'}>
                  {account?.status ? account.status.replace(/_/g, ' ') : 'disconnected'}
                </span>
                {' · '}
                OAuth App:{' '}
                <span className={account?.oauthConfigured ? 'text-slate-200' : 'text-rose-300'}>
                  {account?.oauthConfigured ? 'configured' : 'missing credentials'}
                </span>
              </p>
              {account?.lastError && (
                <p className="text-xs text-rose-400 pt-1">{account.lastError}</p>
              )}
              {account?.lastSuccessAt && (
                <p className="text-[11px] text-slate-500 font-mono">
                  Last successful sync: {formatDateTime(account.lastSuccessAt)}
                  {account.lastHistoryId ? ` · History cursor: ${account.lastHistoryId}` : ''}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isConnected ? (
              <>
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={syncing}
                  className="px-3.5 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold hover:bg-slate-200 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'Syncing...' : 'Sync Inbox Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisconnectConfirm(true)}
                  className="px-3 py-2 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/10 text-xs font-medium cursor-pointer flex items-center gap-1.5"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleConnect}
                disabled={connecting || !account?.oauthConfigured}
                className="px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold hover:bg-slate-200 cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{connecting ? 'Waiting for Google...' : 'Connect Gmail via OAuth'}</span>
              </button>
            )}
          </div>
        </div>

        {disconnectConfirm && (
          <div className="p-3.5 rounded-lg border border-rose-500/30 bg-rose-950/20 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-rose-200">
              Revoke stored OAuth tokens and disconnect this support mailbox?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDisconnectConfirm(false)}
                className="px-3 py-1.5 rounded-md border border-white/10 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-3 py-1.5 rounded-md bg-rose-600 text-xs font-semibold text-white cursor-pointer"
              >
                Confirm Disconnect
              </button>
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-white/[0.06] space-y-2">
          <p className="text-xs font-medium text-slate-300">Authorized Redirect URI (Google Cloud Console)</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-nowrap">
              {redirectUri || '/api/support/gmail/callback'}
            </code>
            <button
              type="button"
              onClick={copyUri}
              className="px-3 py-2 rounded-lg border border-white/[0.08] bg-[#141923] text-xs text-slate-200 hover:text-white cursor-pointer flex items-center gap-1.5 shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
          </div>
          {!account?.oauthConfigured && (
            <p className="text-xs text-slate-400 pt-1">
              To activate live Gmail sync and threaded outbound replies, add server-side Secrets{' '}
              <code className="font-mono text-slate-200">GMAIL_OAUTH_CLIENT_ID</code> and{' '}
              <code className="font-mono text-slate-200">GMAIL_OAUTH_CLIENT_SECRET</code>, authorize the redirect URI above in Google Cloud Console, and sign in with{' '}
              <code className="font-mono text-slate-200">ultragltichsupport@gmail.com</code>. No mock messages are injected while disconnected.
            </p>
          )}
          {isConnected && account?.grantedScopes?.length > 0 && (
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 pt-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Scopes: {account.grantedScopes.join(' · ')}</span>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-white/[0.08] bg-[#0F131A] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06]">
          <h3 className="text-sm font-semibold text-white">Sync History</h3>
        </div>
        {syncLogs.length === 0 ? (
          <p className="px-5 py-8 text-xs text-slate-500 text-center">No Gmail synchronization runs recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-white/[0.06]">
                  <th className="px-5 py-2.5 font-medium">Started</th>
                  <th className="px-3 py-2.5 font-medium">Type</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium text-right">Scanned</th>
                  <th className="px-3 py-2.5 font-medium text-right">Imported</th>
                  <th className="px-3 py-2.5 font-medium text-right">Duplicates</th>
                  <th className="px-5 py-2.5 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {syncLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-2.5 font-mono text-slate-300 whitespace-nowrap">{formatDateTime(log.startedAt)}</td>
                    <td className="px-3 py-2.5 text-slate-400">{log.syncType}</td>
                    <td className={`px-3 py-2.5 font-medium ${log.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {log.status}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">{log.messagesScanned}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">{log.messagesImported}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">{log.duplicatesSkipped}</td>
                    <td className="px-5 py-2.5 text-slate-400 max-w-xs truncate">{log.errorMessage || `${log.durationMs}ms`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
