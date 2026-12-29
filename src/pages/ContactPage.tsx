// ULTRA+ Customer Support Centre (/support & /contact)
// Provides searchable Help Centre, authenticated & guest Submit a Request with attachments,
// My Support Requests portal (with secure expiring guest link support & CSAT),
// and the preserved structured Copyright / DMCA takedown intake & template generator.

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  FileText,
  LifeBuoy,
  Paperclip,
  Scale,
  Search,
  Send,
  Star,
  ThumbsDown,
  ThumbsUp,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePageSEO } from '../hooks/useDocumentTitle';
import {
  fileToOutgoingAttachment,
  supportApi,
  type OutgoingAttachment
} from '../services/supportService';
import {
  DEFAULT_SUPPORT_CATEGORIES,
  SUPPORT_INBOX_EMAIL,
  type SupportCategory,
  type SupportKbArticle,
  type SupportTicket,
  type SupportTicketDetailResult
} from '../types/support';
import { formatBytes, formatDateTime, statusLabel } from '../components/admin/support/SupportCharts';

type PortalTab = 'help' | 'submit' | 'requests' | 'dmca';

export const ContactPage: React.FC<{ onNavigate?: (path: string) => void }> = () => {
  usePageSEO({
    title: 'Support Centre & Help Desk | ULTRA+',
    description:
      'Search help articles, submit a support request with attachments, track your tickets, or file a DMCA copyright takedown notice.',
    path: '/support',
    isPrivate: false,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Support Centre', path: '/support' }
    ]
  });

  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<PortalTab>('help');
  const [categories, setCategories] = useState<SupportCategory[]>([]);

  // Help Centre state
  const [kbArticles, setKbArticles] = useState<SupportKbArticle[]>([]);
  const [kbQuery, setKbQuery] = useState('');
  const [kbCategory, setKbCategory] = useState('all');
  const [kbLoading, setKbLoading] = useState(true);
  const [openArticle, setOpenArticle] = useState<{ article: SupportKbArticle; related: SupportKbArticle[] } | null>(null);
  const [votedId, setVotedId] = useState<string | null>(null);

  // Submit Request state
  const [reqName, setReqName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqCategory, setReqCategory] = useState('playback_streaming');
  const [reqSubject, setReqSubject] = useState('');
  const [reqMessage, setReqMessage] = useState('');
  const [reqContentRef, setReqContentRef] = useState('');
  const [reqAttachments, setReqAttachments] = useState<OutgoingAttachment[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    ticketNumber: string;
    guestLink?: string;
    guestToken?: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // My Requests & Guest Lookup state
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([]);
  const [myLoading, setMyLoading] = useState(false);
  const [activeDetail, setActiveDetail] = useState<SupportTicketDetailResult | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [replying, setReplying] = useState(false);
  const [guestTicketNumber, setGuestTicketNumber] = useState('');
  const [guestToken, setGuestToken] = useState('');
  const [csatScore, setCsatScore] = useState<number>(5);
  const [csatComment, setCsatComment] = useState('');

  // DMCA / Copyright intake (preserved)
  const [dmcaOwner, setDmcaOwner] = useState('');
  const [dmcaEmail, setDmcaEmail] = useState('');
  const [dmcaOrg, setDmcaOrg] = useState('');
  const [dmcaWork, setDmcaWork] = useState('');
  const [dmcaUrl, setDmcaUrl] = useState('');
  const [dmcaExplanation, setDmcaExplanation] = useState('');
  const [dmcaSignature, setDmcaSignature] = useState('');
  const [dmcaGoodFaith, setDmcaGoodFaith] = useState(false);
  const [dmcaAccuracy, setDmcaAccuracy] = useState(false);
  const [dmcaTemplate, setDmcaTemplate] = useState('');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    supportApi
      .getCategories()
      .then(setCategories)
      .catch(() =>
        setCategories(
          DEFAULT_SUPPORT_CATEGORIES.map((c, idx) => ({
            id: `cat-${idx}`,
            ...c,
            isActive: true,
            isCustomerVisible: true,
            createdAt: '',
            updatedAt: ''
          }))
        )
      );

    // Detect deep-linked guest access URL (/support?ticket=ULTRA-...&token=...)
    const qs = new URLSearchParams(window.location.search);
    const tNum = qs.get('ticket');
    const tok = qs.get('token');
    if (tNum && tok) {
      setGuestTicketNumber(tNum);
      setGuestToken(tok);
      setTab('requests');
      supportApi
        .getGuestTicket(tNum, tok)
        .then(setActiveDetail)
        .catch((err) => showToast(err?.message || 'Guest link is invalid or expired.', 'error'));
    }
  }, []);

  useEffect(() => {
    if (user) {
      setReqEmail(user.email || '');
      setReqName(user.name || user.email?.split('@')[0] || '');
    }
  }, [user]);

  const loadKb = async () => {
    setKbLoading(true);
    try {
      const list = await supportApi.listKbArticles({
        category: kbCategory === 'all' ? undefined : kbCategory,
        search: kbQuery.trim() || undefined
      });
      setKbArticles(list);
    } catch {
      setKbArticles([]);
    } finally {
      setKbLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'help') loadKb();
  }, [tab, kbCategory]);

  const loadMyTickets = async () => {
    if (!user) return;
    setMyLoading(true);
    try {
      const res = await supportApi.listMyTickets();
      setMyTickets(res.items);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load your support requests.', 'error');
    } finally {
      setMyLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'requests' && user) loadMyTickets();
  }, [tab, user]);

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    showToast('Copied to clipboard', 'info');
    window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    try {
      const encoded = await Promise.all(files.slice(0, 5).map(fileToOutgoingAttachment));
      setReqAttachments((prev) => [...prev, ...encoded].slice(0, 5));
    } catch (err: any) {
      showToast(err?.message || 'Could not read attachment.', 'error');
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await supportApi.submitTicket({
        name: reqName.trim() || 'ULTRA+ User',
        email: reqEmail.trim(),
        subject: reqSubject.trim(),
        message: reqMessage.trim(),
        categorySlug: reqCategory,
        source: 'support_centre',
        contentRef: reqContentRef.trim() || undefined,
        pageUrl: window.location.href,
        attachments: reqAttachments
      });
      const guestLink = res.guestAccessToken
        ? `${window.location.origin}/support?ticket=${encodeURIComponent(res.ticket.ticketNumber)}&token=${encodeURIComponent(res.guestAccessToken)}`
        : undefined;
      setSubmittedResult({
        ticketNumber: res.ticket.ticketNumber,
        guestLink,
        guestToken: res.guestAccessToken
      });
      setReqSubject('');
      setReqMessage('');
      setReqContentRef('');
      setReqAttachments([]);
      showToast(`Request logged as ${res.ticket.ticketNumber}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not submit request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuestLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestTicketNumber.trim() || !guestToken.trim()) return;
    try {
      const d = await supportApi.getGuestTicket(guestTicketNumber.trim(), guestToken.trim());
      setActiveDetail(d);
    } catch (err: any) {
      showToast(err?.message || 'Unable to verify guest access token.', 'error');
    }
  };

  const handleReplyActive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetail || !replyBody.trim()) return;
    setReplying(true);
    try {
      if (user && activeDetail.ticket.userId === user.id) {
        await supportApi.replyMyTicket(activeDetail.ticket.id, replyBody.trim());
        setActiveDetail(await supportApi.getMyTicketDetail(activeDetail.ticket.id));
      } else if (guestToken) {
        await supportApi.replyGuestTicket(activeDetail.ticket.ticketNumber, guestToken, replyBody.trim());
        setActiveDetail(await supportApi.getGuestTicket(activeDetail.ticket.ticketNumber, guestToken));
      }
      setReplyBody('');
      showToast('Reply sent.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to send reply.', 'error');
    } finally {
      setReplying(false);
    }
  };

  const handleSubmitCsat = async () => {
    if (!activeDetail) return;
    try {
      if (user && activeDetail.ticket.userId === user.id) {
        await supportApi.submitMyTicketCsat(activeDetail.ticket.id, csatScore, csatComment);
        setActiveDetail(await supportApi.getMyTicketDetail(activeDetail.ticket.id));
      } else if (guestToken) {
        await supportApi.submitGuestCsat(activeDetail.ticket.ticketNumber, guestToken, csatScore, csatComment);
        setActiveDetail(await supportApi.getGuestTicket(activeDetail.ticket.ticketNumber, guestToken));
      }
      showToast('Thank you for rating our support.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not submit rating.', 'error');
    }
  };

  const handleGenerateDmcaTemplate = () => {
    const tpl = `To: ${SUPPORT_INBOX_EMAIL}
Subject: [DMCA TAKEDOWN NOTICE] ${dmcaWork || '[Title of Work]'}

Rightsholder / Representative: ${dmcaOwner || '[Full Legal Name]'}
Organization: ${dmcaOrg || '[Organization]'}
Contact Email: ${dmcaEmail || '[Email]'}

Copyrighted Work: ${dmcaWork || '[Description of copyrighted work]'}
Alleged Infringing URL / Reference: ${dmcaUrl || '[Specific URL or identifier]'}

Explanation:
${dmcaExplanation || '[Details explaining why this content is unauthorized]'}

Good Faith Statement: I have a good faith belief that the use of the material in the manner complained of is not authorized by the copyright owner, its agent, or the law.
Accuracy Statement: Under penalty of perjury, the information in this notification is accurate and I am authorized to act on behalf of the copyright owner.

Electronic Signature: ${dmcaSignature || '[Full Legal Name]'}
Date: ${new Date().toISOString().slice(0, 10)}`;
    setDmcaTemplate(tpl);
  };

  const handleSubmitDmca = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dmcaGoodFaith || !dmcaAccuracy) {
      showToast('Please confirm both required legal declarations.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await supportApi.submitTicket({
        name: dmcaOwner.trim(),
        email: dmcaEmail.trim(),
        subject: `[DMCA] Takedown Notice: ${dmcaWork.trim() || 'Copyright Request'}`,
        categorySlug: 'copyright_dmca',
        priority: 'urgent',
        source: 'dmca_form',
        contentRef: dmcaUrl.trim(),
        message: [
          `Organization: ${dmcaOrg || 'N/A'}`,
          `Copyrighted Work: ${dmcaWork}`,
          `Infringing URL / Ref: ${dmcaUrl}`,
          `Explanation: ${dmcaExplanation}`,
          `Electronic Signature: ${dmcaSignature}`,
          `Good Faith & Perjury Declarations: Confirmed`
        ].join('\n')
      });
      setSubmittedResult({ ticketNumber: res.ticket.ticketNumber });
      setTab('submit');
      showToast(`DMCA notice logged under ${res.ticket.ticketNumber}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to submit DMCA notice.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090C12] text-slate-100 pt-24 pb-20 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <header className="space-y-3 border-b border-white/[0.08] pb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">ULTRA+ Support Centre</h1>
              <p className="text-sm text-slate-400 mt-1">
                Search help guides, submit a ticket, track your conversations, or file a copyright notice.
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText(SUPPORT_INBOX_EMAIL, 'mailbox')}
              className="px-3 py-2 rounded-lg border border-white/[0.08] bg-[#0F131A] text-xs font-mono text-slate-300 hover:text-white cursor-pointer flex items-center gap-2"
            >
              <span>{SUPPORT_INBOX_EMAIL}</span>
              {copiedKey === 'mailbox' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
            </button>
          </div>

          <nav aria-label="Support Centre sections" className="flex flex-wrap gap-1 pt-2">
            {(
              [
                { id: 'help', label: 'Help Centre', icon: BookOpen },
                { id: 'submit', label: 'Submit a Request', icon: LifeBuoy },
                { id: 'requests', label: 'My Support Requests', icon: FileText },
                { id: 'dmca', label: 'Copyright & DMCA', icon: Scale }
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { setTab(item.id); setSubmittedResult(null); }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                    tab === item.id ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </header>

        {/* TAB 1: HELP CENTRE */}
        {tab === 'help' && (
          <section className="space-y-6">
            {openArticle ? (
              <article className="p-6 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-5">
                <button
                  type="button"
                  onClick={() => setOpenArticle(null)}
                  className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to articles
                </button>
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">{openArticle.article.category}</p>
                  <h2 className="text-xl font-semibold text-white">{openArticle.article.title}</h2>
                </div>
                <div className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed border-t border-white/[0.06] pt-4">
                  {openArticle.article.content}
                </div>

                <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="text-slate-400">Was this article helpful?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={votedId === openArticle.article.id}
                      onClick={async () => {
                        await supportApi.voteKbArticle(openArticle.article.id, true).catch(() => {});
                        setVotedId(openArticle.article.id);
                        showToast('Thanks for your feedback.', 'info');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-white/[0.08] text-slate-200 hover:bg-white/[0.05] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" /> Yes ({openArticle.article.helpfulCount})
                    </button>
                    <button
                      type="button"
                      disabled={votedId === openArticle.article.id}
                      onClick={async () => {
                        await supportApi.voteKbArticle(openArticle.article.id, false).catch(() => {});
                        setVotedId(openArticle.article.id);
                        showToast('Thanks — we will improve this guide.', 'info');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-white/[0.08] text-slate-200 hover:bg-white/[0.05] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" /> No ({openArticle.article.unhelpfulCount})
                    </button>
                  </div>
                </div>
              </article>
            ) : (
              <>
                <form
                  onSubmit={(e) => { e.preventDefault(); loadKb(); }}
                  className="flex flex-wrap gap-2"
                >
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={kbQuery}
                      onChange={(e) => setKbQuery(e.target.value)}
                      placeholder="Search help articles (e.g. playback, watch party, account)..."
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0F131A] border border-white/[0.08] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-slate-500"
                    />
                  </div>
                  <select
                    value={kbCategory}
                    onChange={(e) => setKbCategory(e.target.value)}
                    className="px-3 py-2.5 rounded-lg bg-[#0F131A] border border-white/[0.08] text-sm text-slate-200"
                  >
                    <option value="all">All topics</option>
                    <option value="playback">Playback</option>
                    <option value="accounts">Accounts</option>
                    <option value="legal">Legal & DMCA</option>
                    <option value="security">Security</option>
                    <option value="general">General</option>
                  </select>
                  <button type="submit" className="px-4 py-2.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer">
                    Search
                  </button>
                </form>

                {kbLoading ? (
                  <p className="text-xs text-slate-500 py-8 text-center">Loading help articles...</p>
                ) : kbArticles.length === 0 ? (
                  <div className="p-8 rounded-xl border border-white/[0.08] bg-[#0F131A] text-center space-y-3">
                    <p className="text-sm text-slate-300">No published help articles match your search yet.</p>
                    <button
                      type="button"
                      onClick={() => setTab('submit')}
                      className="px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer"
                    >
                      Submit a Support Request
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-xl bg-[#0F131A]">
                    {kbArticles.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        onClick={async () => {
                          try {
                            setOpenArticle(await supportApi.getKbArticle(art.slug));
                          } catch {
                            setOpenArticle({ article: art, related: [] });
                          }
                        }}
                        className="w-full p-5 text-left hover:bg-white/[0.03] transition-colors cursor-pointer space-y-1"
                      >
                        <p className="text-[11px] text-slate-500 uppercase tracking-wide">{art.category}</p>
                        <h3 className="text-sm font-semibold text-white">{art.title}</h3>
                        <p className="text-xs text-slate-400 line-clamp-2">{art.summary || art.content}</p>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* TAB 2: SUBMIT A REQUEST */}
        {tab === 'submit' && (
          <section className="max-w-2xl">
            {submittedResult ? (
              <div className="p-6 rounded-xl border border-emerald-500/30 bg-emerald-950/15 space-y-4">
                <h2 className="text-lg font-semibold text-white">Request Received</h2>
                <p className="text-sm text-slate-300">
                  Your ticket reference is{' '}
                  <strong className="font-mono text-white">{submittedResult.ticketNumber}</strong>.
                </p>
                {submittedResult.guestLink && (
                  <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                    <p className="text-xs text-slate-300">
                      Save this secure private link to check replies and respond without creating an account:
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-[11px] font-mono text-slate-300 truncate">
                        {submittedResult.guestLink}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText(submittedResult.guestLink!, 'guest')}
                        className="px-3 py-2 rounded-lg border border-white/10 text-xs text-white cursor-pointer shrink-0"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setSubmittedResult(null)}
                  className="px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Submit Another Request
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitRequest} className="p-6 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-4">
                <h2 className="text-base font-semibold text-white">Submit a Support Request</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="text-slate-400">Your Name</span>
                    <input
                      type="text"
                      required
                      value={reqName}
                      onChange={(e) => setReqName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-slate-400">Contact Email</span>
                    <input
                      type="email"
                      required
                      value={reqEmail}
                      onChange={(e) => setReqEmail(e.target.value)}
                      readOnly={Boolean(user?.email)}
                      className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white read-only:opacity-75"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Category</span>
                  <select
                    value={reqCategory}
                    onChange={(e) => setReqCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white"
                  >
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>{c.name}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Subject</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={reqSubject}
                    onChange={(e) => setReqSubject(e.target.value)}
                    placeholder="Brief summary of the issue"
                    className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Relevant Page or Title (optional)</span>
                  <input
                    type="text"
                    value={reqContentRef}
                    onChange={(e) => setReqContentRef(e.target.value)}
                    placeholder="e.g. Watch Party room code, movie title, or URL"
                    className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Description</span>
                  <textarea
                    rows={5}
                    required
                    minLength={10}
                    value={reqMessage}
                    onChange={(e) => setReqMessage(e.target.value)}
                    placeholder="Describe what happened and any steps to reproduce..."
                    className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white"
                  />
                </label>

                <div className="space-y-2">
                  <input ref={fileRef} type="file" multiple className="hidden" onChange={handlePickFiles} />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg border border-white/[0.08] text-xs text-slate-300 hover:text-white cursor-pointer flex items-center gap-1.5"
                  >
                    <Paperclip className="w-3.5 h-3.5" /> Attach Screenshots or Logs (max 5, 10MB each)
                  </button>
                  {reqAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {reqAttachments.map((att, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] text-[11px] text-slate-300">
                          {att.filename}
                          <button type="button" onClick={() => setReqAttachments((p) => p.filter((_, i) => i !== idx))} className="text-slate-500 hover:text-white cursor-pointer">
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg bg-white text-slate-950 text-xs font-semibold hover:bg-slate-200 cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Submitting...' : 'Submit Support Request'}</span>
                </button>
              </form>
            )}
          </section>
        )}

        {/* TAB 3: MY SUPPORT REQUESTS & GUEST TOKEN LOOKUP */}
        {tab === 'requests' && (
          <section className="space-y-6">
            {activeDetail ? (
              <div className="p-6 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-5">
                <button
                  type="button"
                  onClick={() => setActiveDetail(null)}
                  className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to requests
                </button>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.06] pb-4">
                  <div>
                    <p className="text-xs font-mono text-slate-400">{activeDetail.ticket.ticketNumber}</p>
                    <h2 className="text-lg font-semibold text-white">{activeDetail.ticket.subject}</h2>
                  </div>
                  <span className="text-xs font-medium text-slate-200">{statusLabel(activeDetail.ticket.status)}</span>
                </div>

                <div className="space-y-3">
                  {activeDetail.messages.map((m) => (
                    <div key={m.id} className="p-3.5 rounded-lg border border-white/[0.06] bg-[#090C12] text-xs space-y-1.5">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span className="font-medium text-white">{m.senderName}</span>
                        <span className="font-mono">{formatDateTime(m.createdAt)}</span>
                      </div>
                      <p className="text-slate-200 whitespace-pre-wrap">{m.bodyText}</p>
                    </div>
                  ))}
                  {activeDetail.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {activeDetail.attachments.map((att) => (
                        <a
                          key={att.id}
                          href={att.signedUrl || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-white/[0.08] text-xs text-slate-300 hover:text-white"
                        >
                          <Paperclip className="w-3 h-3" /> {att.originalFilename} ({formatBytes(att.sizeBytes)})
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <form onSubmit={handleReplyActive} className="space-y-2 pt-3 border-t border-white/[0.06]">
                  <textarea
                    rows={3}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a follow-up reply..."
                    className="w-full p-3 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {['resolved', 'closed'].includes(activeDetail.ticket.status) && user && (
                      <button
                        type="button"
                        onClick={async () => {
                          await supportApi.reopenMyTicket(activeDetail.ticket.id);
                          setActiveDetail(await supportApi.getMyTicketDetail(activeDetail.ticket.id));
                          showToast('Ticket reopened.', 'info');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-300 cursor-pointer"
                      >
                        Reopen Ticket
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={replying || !replyBody.trim()}
                      className="ml-auto px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      {replying ? 'Sending...' : 'Send Reply'}
                    </button>
                  </div>
                </form>

                {['resolved', 'closed'].includes(activeDetail.ticket.status) && !activeDetail.ticket.csatScore && (
                  <div className="p-4 rounded-lg border border-white/[0.08] bg-[#090C12] space-y-2.5">
                    <p className="text-xs font-medium text-white">Rate your support experience</p>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCsatScore(n)}
                          className={`p-1.5 cursor-pointer ${n <= csatScore ? 'text-amber-400' : 'text-slate-600'}`}
                          aria-label={`Rate ${n} out of 5`}
                        >
                          <Star className="w-4 h-4 fill-current" />
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={csatComment}
                      onChange={(e) => setCsatComment(e.target.value)}
                      placeholder="Optional comment..."
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0F131A] border border-white/[0.08] text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleSubmitCsat}
                      className="px-3.5 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer"
                    >
                      Submit Rating
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                {user ? (
                  <div className="rounded-xl border border-white/[0.08] bg-[#0F131A] divide-y divide-white/[0.05]">
                    {myLoading ? (
                      <p className="p-6 text-xs text-slate-500 text-center">Loading your requests...</p>
                    ) : myTickets.length === 0 ? (
                      <p className="p-8 text-xs text-slate-500 text-center">You have not submitted any support requests yet.</p>
                    ) : (
                      myTickets.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={async () => setActiveDetail(await supportApi.getMyTicketDetail(t.id))}
                          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono text-slate-500">{t.ticketNumber}</p>
                            <p className="text-sm font-medium text-white truncate">{t.subject}</p>
                          </div>
                          <span className="text-xs text-slate-400 shrink-0">{statusLabel(t.status)}</span>
                        </button>
                      ))
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleGuestLookup} className="p-6 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3 max-w-lg">
                    <h2 className="text-sm font-semibold text-white">Guest Ticket Lookup</h2>
                    <p className="text-xs text-slate-400">
                      Sign in to view all your requests, or enter your ticket reference and private access token provided on submission.
                    </p>
                    <input
                      type="text"
                      required
                      value={guestTicketNumber}
                      onChange={(e) => setGuestTicketNumber(e.target.value)}
                      placeholder="ULTRA-2026-000001"
                      className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white font-mono"
                    />
                    <input
                      type="text"
                      required
                      value={guestToken}
                      onChange={(e) => setGuestToken(e.target.value)}
                      placeholder="Private access token"
                      className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white font-mono"
                    />
                    <button type="submit" className="px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer">
                      Open Ticket
                    </button>
                  </form>
                )}
              </>
            )}
          </section>
        )}

        {/* TAB 4: COPYRIGHT & DMCA (PRESERVED) */}
        {tab === 'dmca' && (
          <section className="max-w-2xl space-y-5">
            <form onSubmit={handleSubmitDmca} className="p-6 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">Copyright & DMCA Takedown Notice</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Formal notices are routed directly to <span className="font-mono text-slate-200">{SUPPORT_INBOX_EMAIL}</span> with urgent priority.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input required value={dmcaOwner} onChange={(e) => setDmcaOwner(e.target.value)} placeholder="Rightsholder / Representative Name" className="px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white" />
                <input required type="email" value={dmcaEmail} onChange={(e) => setDmcaEmail(e.target.value)} placeholder="Contact Email" className="px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white" />
              </div>
              <input value={dmcaOrg} onChange={(e) => setDmcaOrg(e.target.value)} placeholder="Organization / Studio (optional)" className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
              <input required value={dmcaWork} onChange={(e) => setDmcaWork(e.target.value)} placeholder="Title or description of copyrighted work" className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
              <input required value={dmcaUrl} onChange={(e) => setDmcaUrl(e.target.value)} placeholder="Specific infringing URL or content reference" className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
              <textarea required rows={3} value={dmcaExplanation} onChange={(e) => setDmcaExplanation(e.target.value)} placeholder="Explanation of infringement..." className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
              <input required value={dmcaSignature} onChange={(e) => setDmcaSignature(e.target.value)} placeholder="Electronic Signature (Full Legal Name)" className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />

              <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={dmcaGoodFaith} onChange={(e) => setDmcaGoodFaith(e.target.checked)} className="mt-0.5" />
                <span>I have a good faith belief that use of the material is not authorized by the copyright owner, its agent, or the law.</span>
              </label>
              <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={dmcaAccuracy} onChange={(e) => setDmcaAccuracy(e.target.checked)} className="mt-0.5" />
                <span>Under penalty of perjury, the information provided is accurate and I am authorized to act on behalf of the copyright owner.</span>
              </label>

              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50">
                  {submitting ? 'Submitting...' : 'Submit Takedown Notice'}
                </button>
                <button type="button" onClick={handleGenerateDmcaTemplate} className="px-4 py-2 rounded-lg border border-white/[0.1] text-xs text-slate-200 cursor-pointer">
                  Generate Email Template
                </button>
              </div>
            </form>

            {dmcaTemplate && (
              <div className="p-4 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-white">Generated DMCA Notice Template</span>
                  <button type="button" onClick={() => copyText(dmcaTemplate, 'dmca')} className="text-slate-300 hover:text-white cursor-pointer">Copy</button>
                </div>
                <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap">{dmcaTemplate}</pre>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
