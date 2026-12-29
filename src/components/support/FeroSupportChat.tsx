// ULTRA+ FERO AI Support Chat Experience
// Connects directly to the Gemini-backed /api/support/fero/* endpoints.
// Transparent AI identity, conversation history, honest error/retry handling (preserves text),
// consent-gated human escalation with duplicate ticket detection, and zero fake confirmations.

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Headphones,
  History,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { supportApi } from '../../services/supportService';
import type {
  FeroConfidenceLevel,
  FeroEscalationPreviewResult,
  FeroStatusInfo,
  FeroSupportConversation,
  FeroSupportMessage,
  SupportTicket
} from '../../types/support';
import { formatDateTime, formatRelativeTime } from '../admin/support/SupportCharts';

const GUEST_FERO_TOKEN_KEY = 'ultra_support_fero_guest_token';

interface Props {
  onBackToSelection: () => void;
  onSwitchToHuman: (prefillSubject?: string) => void;
  onOpenTicket?: (ticketNumber: string, guestToken?: string) => void;
  initialConversationId?: string | null;
}

const CONFIDENCE_LABELS: Record<FeroConfidenceLevel, { label: string; className: string }> = {
  verified: { label: 'Verified', className: 'text-emerald-300 border-emerald-500/30 bg-emerald-950/30' },
  likely: { label: 'Likely cause', className: 'text-sky-300 border-sky-500/30 bg-sky-950/30' },
  troubleshooting: { label: 'Troubleshooting', className: 'text-indigo-300 border-indigo-500/30 bg-indigo-950/30' },
  unknown: { label: 'Needs confirmation', className: 'text-amber-300 border-amber-500/30 bg-amber-950/30' }
};

// Safe inline formatter for **bold** and `code` without raw HTML injection.
function renderFormattedInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-white/10 font-mono text-[11px] text-sky-200">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function readGuestToken(): string | undefined {
  try {
    return localStorage.getItem(GUEST_FERO_TOKEN_KEY) || undefined;
  } catch {
    return undefined;
  }
}

function saveGuestToken(tok?: string) {
  if (!tok) return;
  try {
    localStorage.setItem(GUEST_FERO_TOKEN_KEY, tok);
  } catch {
    // Non-fatal storage guard
  }
}

export const FeroSupportChat: React.FC<Props> = ({
  onBackToSelection,
  onSwitchToHuman,
  onOpenTicket,
  initialConversationId
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [status, setStatus] = useState<FeroStatusInfo | null>(null);
  const [conversations, setConversations] = useState<FeroSupportConversation[]>([]);
  const [activeConv, setActiveConv] = useState<FeroSupportConversation | null>(null);
  const [messages, setMessages] = useState<FeroSupportMessage[]>([]);
  const [linkedTicket, setLinkedTicket] = useState<SupportTicket | null>(null);
  const [guestToken, setGuestToken] = useState<string | undefined>(() => (user ? undefined : readGuestToken()));

  const [loadingList, setLoadingList] = useState(true);
  const [loadingChat, setLoadingChat] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<{ message: string; failedText: string } | null>(null);

  // Escalation modal state
  const [escOpen, setEscOpen] = useState(false);
  const [escLoading, setEscLoading] = useState(false);
  const [escPreview, setEscPreview] = useState<FeroEscalationPreviewResult | null>(null);
  const [escReason, setEscReason] = useState('');
  const [escConsent, setEscConsent] = useState(false);
  const [escEmail, setEscEmail] = useState(user?.email || '');
  const [escName, setEscName] = useState(user?.name || '');
  const [escEmailOptIn, setEscEmailOptIn] = useState(false);
  const [escTargetTicketId, setEscTargetTicketId] = useState<string>('');
  const [escSubmitting, setEscSubmitting] = useState(false);
  const [escResult, setEscResult] = useState<{
    ticketNumber: string;
    guestAccessToken?: string;
    continuedExisting: boolean;
  } | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (user) {
      setEscEmail(user.email || '');
      setEscName(user.name || user.email?.split('@')[0] || '');
      setGuestToken(undefined);
    }
  }, [user]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const loadBootstrap = async () => {
    setLoadingList(true);
    try {
      const [feroStat, convList] = await Promise.all([
        supportApi.getFeroStatus().catch(() => null),
        supportApi.listFeroConversations(user ? undefined : guestToken).catch(() => [])
      ]);
      if (feroStat) setStatus(feroStat);
      setConversations(convList);

      const targetId = initialConversationId || convList[0]?.id;
      if (targetId) {
        await openConversation(targetId);
      }
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, [user?.id]);

  const openConversation = async (id: string) => {
    setLoadingChat(true);
    setSendError(null);
    setHistoryOpen(false);
    try {
      const detail = await supportApi.getFeroConversationDetail(id, user ? undefined : guestToken);
      setActiveConv(detail.conversation);
      setMessages(detail.messages);
      setLinkedTicket(detail.linkedTicket || null);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load conversation.', 'error');
    } finally {
      setLoadingChat(false);
    }
  };

  const startNewConversation = async (): Promise<{ conv: FeroSupportConversation; tok?: string } | null> => {
    setSendError(null);
    try {
      const created = await supportApi.createFeroConversation(
        'FERO Support Chat',
        user ? undefined : guestToken
      );
      const effectiveTok = created.guestToken || guestToken;
      if (!user && created.guestToken) {
        setGuestToken(created.guestToken);
        saveGuestToken(created.guestToken);
      }
      setActiveConv(created.conversation);
      setMessages([]);
      setLinkedTicket(null);
      setConversations((prev) => [
        created.conversation,
        ...prev.filter((c) => c.id !== created.conversation.id)
      ]);
      setHistoryOpen(false);
      return { conv: created.conversation, tok: effectiveTok };
    } catch (err: any) {
      showToast(err?.message || 'Could not start a new FERO chat.', 'error');
      return null;
    }
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? draft).trim();
    if (!text || sending) return;
    setSendError(null);
    setSending(true);
    if (rawText === undefined) setDraft('');

    try {
      let conv = activeConv;
      let tok = user ? undefined : guestToken;
      if (!conv) {
        const created = await startNewConversation();
        if (!created) {
          setDraft(text);
          setSending(false);
          return;
        }
        conv = created.conv;
        tok = user ? undefined : created.tok;
      }

      const res = await supportApi.sendFeroMessage(conv.id, text, tok);
      setActiveConv(res.conversation);
      setMessages((prev) => [...prev, res.customerMessage, res.aiMessage]);
      setConversations((prev) =>
        [res.conversation, ...prev.filter((c) => c.id !== res.conversation.id)].sort((a, b) =>
          b.lastMessageAt.localeCompare(a.lastMessageAt)
        )
      );
    } catch (err: any) {
      // Preserve customer message text so they can retry without retyping
      setDraft(text);
      setSendError({
        message:
          err?.message ||
          'FERO AI could not respond right now. Your message was kept below—retry or switch to Human Support.',
        failedText: text
      });
    } finally {
      setSending(false);
    }
  };

  const handleEndConversation = async () => {
    if (!activeConv) return;
    try {
      const updated = await supportApi.endFeroConversation(
        activeConv.id,
        'Ended by customer',
        user ? undefined : guestToken
      );
      setActiveConv(updated);
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast('Conversation ended. You can reopen it anytime from history.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Could not end conversation.', 'error');
    }
  };

  const openEscalationModal = async () => {
    if (!activeConv || messages.length === 0) {
      onSwitchToHuman();
      return;
    }
    setEscOpen(true);
    setEscResult(null);
    setEscConsent(false);
    setEscTargetTicketId('');
    setEscLoading(true);
    try {
      const preview = await supportApi.previewFeroEscalation(
        activeConv.id,
        { reason: escReason || undefined, email: escEmail || undefined },
        user ? undefined : guestToken
      );
      setEscPreview(preview);
    } catch (err: any) {
      showToast(err?.message || 'Could not prepare escalation summary.', 'error');
      setEscOpen(false);
    } finally {
      setEscLoading(false);
    }
  };

  const handleConfirmEscalation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !escConsent) return;
    setEscSubmitting(true);
    try {
      const res = await supportApi.escalateFeroConversation(
        activeConv.id,
        {
          consentConfirmed: true,
          reason: escReason.trim() || escPreview?.summary.escalationReason,
          email: escEmail.trim(),
          name: escName.trim() || undefined,
          emailOptIn: escEmailOptIn,
          continueExistingTicketId: escTargetTicketId || null,
          subject: escPreview?.summary.suggestedSubject,
          categorySlug: escPreview?.summary.suggestedCategorySlug
        },
        user ? undefined : guestToken
      );
      setEscResult({
        ticketNumber: res.ticket.ticketNumber,
        guestAccessToken: res.guestAccessToken,
        continuedExisting: res.continuedExisting
      });
      setActiveConv(res.conversation);
      setLinkedTicket(res.ticket);
      setConversations((prev) => prev.map((c) => (c.id === res.conversation.id ? res.conversation : c)));
      showToast(`Escalated to human support (${res.ticket.ticketNumber})`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Escalation failed. Please try again or use the Human Support form.', 'error');
    } finally {
      setEscSubmitting(false);
    }
  };

  const lastAiMsg = [...messages].reverse().find((m) => m.senderType === 'fero_ai');
  const shouldHighlightEscalation = Boolean(lastAiMsg?.metadata?.suggestEscalation);

  return (
    <div className="space-y-4">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToSelection}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to support options</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="lg:hidden px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#0F131A] text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>History ({conversations.length})</span>
          </button>
          <button
            type="button"
            onClick={openEscalationModal}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
              shouldHighlightEscalation
                ? 'bg-white text-slate-950 hover:bg-slate-200'
                : 'border border-white/[0.12] bg-[#0F131A] text-slate-200 hover:text-white hover:border-white/25'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>Talk to a Human</span>
          </button>
        </div>
      </div>

      {/* Unavailable banner */}
      {status && !status.available && (
        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-950/20 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-medium">FERO AI Support is currently unavailable</p>
              <p className="text-amber-200/80">
                {status.reason || 'You can contact a human representative directly right now.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSwitchToHuman()}
            className="px-3.5 py-1.5 rounded-lg bg-white text-slate-950 font-semibold cursor-pointer"
          >
            Contact Human Support
          </button>
        </div>
      )}

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-white/[0.08] bg-[#0F131A] overflow-hidden min-h-[600px]">
        {/* History Sidebar */}
        <aside
          className={`${
            historyOpen ? 'flex' : 'hidden'
          } lg:flex lg:col-span-3 flex-col border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#0C1016]`}
        >
          <div className="p-3.5 border-b border-white/[0.08] space-y-2.5">
            <button
              type="button"
              onClick={startNewConversation}
              className="w-full px-3 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-200 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>New Conversation</span>
            </button>
            <p className="text-[11px] text-slate-500">
              {user ? 'Saved to your ULTRA+ account' : 'Saved for this browser session'}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05] max-h-[500px]">
            {loadingList ? (
              <p className="p-4 text-xs text-slate-500">Loading history...</p>
            ) : conversations.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">Your past FERO support conversations will appear here.</p>
            ) : (
              conversations.map((c) => {
                const active = activeConv?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openConversation(c.id)}
                    className={`w-full p-3.5 text-left space-y-1 transition-colors cursor-pointer ${
                      active ? 'bg-[#171D28]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <p className="text-xs font-medium text-white truncate">{c.title}</p>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span
                        className={
                          c.status === 'escalated'
                            ? 'text-sky-400'
                            : c.status === 'ended'
                              ? 'text-slate-500'
                              : 'text-emerald-400'
                        }
                      >
                        {c.status === 'escalated' ? 'Escalated' : c.status === 'ended' ? 'Ended' : 'Active'}
                      </span>
                      <span className="text-slate-500 font-mono">{formatRelativeTime(c.lastMessageAt)}</span>
                    </div>
                    {c.outcome && <p className="text-[10px] text-slate-400 truncate">{c.outcome}</p>}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Chat Area */}
        <div className="lg:col-span-9 flex flex-col min-w-0">
          {/* Chat Header */}
          <header className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-[#0C1016]/60">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-sky-300" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-white truncate">FERO AI Support</h2>
                  <span className="text-[10px] uppercase tracking-wider font-medium px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-950/30 text-sky-300">
                    AI Assistant
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate">
                  Immediate automated help · Escalate to a human anytime
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeConv && activeConv.status === 'active' && messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleEndConversation}
                  className="px-2.5 py-1 rounded-md border border-white/[0.1] text-[11px] text-slate-300 hover:text-white cursor-pointer"
                >
                  End Conversation
                </button>
              )}
              {linkedTicket && (
                <button
                  type="button"
                  onClick={() => onOpenTicket?.(linkedTicket.ticketNumber)}
                  className="px-2.5 py-1 rounded-md border border-emerald-500/30 bg-emerald-950/25 text-[11px] font-mono text-emerald-300 hover:text-white cursor-pointer"
                >
                  Ticket {linkedTicket.ticketNumber}
                </button>
              )}
            </div>
          </header>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 max-h-[460px]">
            {loadingChat ? (
              <p className="text-xs text-slate-500 text-center py-10">Loading conversation...</p>
            ) : messages.length === 0 ? (
              <div className="space-y-6 py-4 max-w-2xl">
                <div className="space-y-1.5">
                  <p className="text-base font-semibold text-white">Hey — what can I help you with?</p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Ask about playback, sign-in, Continue Watching, profiles, Watch Party, or anything else on ULTRA+. Don’t share passwords or private keys.
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">Common questions</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(status?.suggestedQuestions || []).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => handleSend(q.prompt)}
                        className="p-3 rounded-xl border border-white/[0.08] bg-[#090C12] hover:border-white/20 text-left transition-colors cursor-pointer space-y-0.5"
                      >
                        <p className="text-xs font-medium text-slate-100">{q.label}</p>
                        <p className="text-[11px] text-slate-500 line-clamp-1">{q.prompt}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((m) => {
                const isUser = m.senderType === 'customer';
                const showUnknownBadge = !isUser && m.metadata?.confidence === 'unknown';
                const conf = showUnknownBadge ? CONFIDENCE_LABELS.unknown : null;
                return (
                  <div key={m.id} className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="w-3.5 h-3.5 text-sky-300" />
                      </div>
                    )}
                    <div
                      className={`max-w-[82%] rounded-xl px-4 py-3 text-xs leading-relaxed space-y-2 ${
                        isUser
                          ? 'bg-white text-slate-950 font-medium'
                          : 'bg-[#090C12] border border-white/[0.08] text-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                        <span className={isUser ? 'text-slate-600 font-semibold' : 'text-sky-300 font-semibold'}>
                          {isUser ? 'You' : 'FERO'}
                        </span>
                        <div className="flex items-center gap-2">
                          {conf && (
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-medium ${conf.className}`}>
                              {conf.label}
                            </span>
                          )}
                          <span className="text-slate-500 font-mono">
                            {formatDateTime(m.createdAt)}
                          </span>
                        </div>
                      </div>
                      <div className="whitespace-pre-wrap break-words leading-relaxed">
                        {isUser ? m.content : renderFormattedInline(m.content)}
                      </div>
                      {!isUser && m.metadata?.suggestEscalation && activeConv?.status !== 'escalated' && (
                        <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400">
                            {m.metadata.escalationReason || 'Would you like a human agent to review this?'}
                          </span>
                          <button
                            type="button"
                            onClick={openEscalationModal}
                            className="px-2.5 py-1 rounded-md bg-white text-slate-950 text-[11px] font-semibold cursor-pointer hover:bg-slate-200"
                          >
                            Talk to a Human
                          </button>
                        </div>
                      )}
                    </div>
                    {isUser && (
                      <div className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
                        <User className="w-3.5 h-3.5 text-slate-200" />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex gap-3 items-start" role="status" aria-live="polite">
                <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0">
                  <Bot className="w-3.5 h-3.5 text-sky-300" />
                </div>
                <div className="px-4 py-3 rounded-xl bg-[#090C12] border border-white/[0.08] text-xs text-slate-400 flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
                  <span>FERO is thinking...</span>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Error banner with retry */}
          {sendError && (
            <div className="mx-5 mb-2 px-3.5 py-2.5 rounded-lg border border-rose-500/30 bg-rose-950/25 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
              <span>{sendError.message}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSend(sendError.failedText)}
                  className="px-2.5 py-1 rounded bg-white text-slate-950 font-semibold cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchToHuman()}
                  className="px-2.5 py-1 rounded border border-white/20 text-white cursor-pointer"
                >
                  Human Support
                </button>
              </div>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-4 border-t border-white/[0.08] bg-[#0C1016] space-y-2"
          >
            {activeConv?.status === 'escalated' && linkedTicket && (
              <div className="px-3 py-2 rounded-lg border border-sky-500/25 bg-sky-950/20 text-[11px] text-sky-200 flex items-center justify-between gap-2">
                <span>This chat was escalated to ticket {linkedTicket.ticketNumber}.</span>
                <button
                  type="button"
                  onClick={() => onOpenTicket?.(linkedTicket.ticketNumber)}
                  className="underline font-medium hover:text-white cursor-pointer"
                >
                  View ticket
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <textarea
                rows={2}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Describe your issue (device, browser, exact error, what you tried)..."
                aria-label="Message FERO AI Support"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#090C12] border border-white/[0.1] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-slate-400 resize-none"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="px-4 rounded-xl bg-white text-slate-950 text-xs font-semibold hover:bg-slate-200 disabled:opacity-40 cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
            <p className="text-[10px] text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3 h-3" />
              <span>FERO is an AI assistant and cannot view private account data or close tickets. Press Enter to send.</span>
            </p>
          </form>
        </div>
      </div>

      {/* Escalation Consent Modal */}
      {escOpen && (
        <div role="dialog" aria-modal="true" aria-label="Escalate to Human Support" className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0F131A] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-white">Escalate to Human Support</h3>
                <p className="text-xs text-slate-400">
                  Review the summary that will be shared with a human ULTRA+ representative before submitting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEscOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close escalation dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {escResult ? (
              <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-950/20 space-y-3 text-xs">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {escResult.continuedExisting
                      ? `Updated existing ticket ${escResult.ticketNumber}`
                      : `Human support ticket created: ${escResult.ticketNumber}`}
                  </span>
                </div>
                <p className="text-slate-300">
                  Labeled <strong className="text-white">Source: FERO AI Escalation</strong>. You can track all human replies under My Support Requests.
                </p>
                {escResult.guestAccessToken && (
                  <p className="text-[11px] font-mono text-slate-300 break-all bg-[#090C12] p-2.5 rounded border border-white/[0.08]">
                    Guest access token (save this): {escResult.guestAccessToken}
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEscOpen(false);
                      onOpenTicket?.(escResult.ticketNumber, escResult.guestAccessToken);
                    }}
                    className="px-4 py-2 rounded-lg bg-white text-slate-950 font-semibold cursor-pointer"
                  >
                    View Support Ticket
                  </button>
                </div>
              </div>
            ) : escLoading ? (
              <div className="py-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Preparing conversation summary...</span>
              </div>
            ) : (
              <form onSubmit={handleConfirmEscalation} className="space-y-4 text-xs">
                {escPreview && (
                  <div className="p-3.5 rounded-xl border border-white/[0.08] bg-[#090C12] space-y-2">
                    <p className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">Summary to share</p>
                    <p className="text-slate-200"><strong className="text-white">Issue:</strong> {escPreview.summary.customerProblem}</p>
                    <p className="text-slate-300"><strong className="text-white">AI understanding:</strong> {escPreview.summary.aiUnderstanding}</p>
                    <p className="text-slate-300"><strong className="text-white">Steps discussed:</strong> {escPreview.summary.stepsAttempted.join('; ')}</p>
                    <p className="text-slate-300"><strong className="text-white">Error / details:</strong> {escPreview.summary.errorDetails}</p>
                  </div>
                )}

                {escPreview && escPreview.existingOpenTickets.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-slate-300 font-medium block">
                      You already have an open ticket — attach this conversation or create a new one?
                    </label>
                    <select
                      value={escTargetTicketId}
                      onChange={(e) => setEscTargetTicketId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.1] text-white"
                    >
                      <option value="">Create a new support ticket</option>
                      {escPreview.existingOpenTickets.map((t) => (
                        <option key={t.id} value={t.id}>
                          Continue {t.ticketNumber}: {t.subject}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {!user && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-slate-400">Your Name</span>
                      <input
                        type="text"
                        required
                        value={escName}
                        onChange={(e) => setEscName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.1] text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">Contact Email</span>
                      <input
                        type="email"
                        required
                        value={escEmail}
                        onChange={(e) => setEscEmail(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.1] text-white"
                      />
                    </label>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="text-slate-400">Why are you escalating? (optional)</span>
                  <input
                    type="text"
                    value={escReason}
                    onChange={(e) => setEscReason(e.target.value)}
                    placeholder="e.g. Issue persisted after trying troubleshooting steps"
                    className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.1] text-white"
                  />
                </label>

                <label className="flex items-start gap-2.5 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={escEmailOptIn}
                    onChange={(e) => setEscEmailOptIn(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>Receive support updates by email. (Optional — otherwise all updates stay in-app.)</span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-white/[0.08] bg-[#0C1016] text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={escConsent}
                    onChange={(e) => setEscConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="flex items-start gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      I consent to sharing this conversation summary and context with the ULTRA+ human support team to resolve my request.
                    </span>
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEscOpen(false)}
                    className="px-3.5 py-2 rounded-lg border border-white/[0.1] text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={escSubmitting || !escConsent}
                    className="px-4 py-2 rounded-lg bg-white text-slate-950 font-semibold hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    {escSubmitting ? 'Creating Ticket...' : escTargetTicketId ? 'Attach to Existing Ticket' : 'Escalate to Human Support'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
