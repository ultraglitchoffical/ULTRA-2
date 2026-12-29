// Unified split-pane Support Ticket Workspace (Inbox, My Tickets, All Tickets, Unassigned).
// Zero card-in-card nesting, quiet hairline separators, keyboard shortcuts (j/k/Esc),
// strictly distinguished Public Reply vs Private Internal Note, merge/link modals, attachments.

import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Headphones,
  Link2,
  Lock,
  Mail,
  Merge,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Square,
  Tag,
  User,
  X
} from 'lucide-react';
import {
  fileToOutgoingAttachment,
  supportApi,
  type OutgoingAttachment
} from '../../../services/supportService';
import {
  SUPPORT_PRIORITIES,
  SUPPORT_SOURCE_LABELS,
  SUPPORT_STATUSES,
  getCanonicalStatusGroup,
  type SupportAdminMember,
  type SupportCategory,
  type SupportSavedReply,
  type SupportTicket,
  type SupportTicketDetailResult,
  type SupportTicketLinkType,
  type SupportTicketPriority,
  type SupportTicketStatus
} from '../../../types/support';
import {
  formatBytes,
  formatDateTime,
  formatRelativeTime,
  getPriorityTextColor,
  getStatusDotColor,
  priorityLabel,
  statusLabel
} from './SupportCharts';

interface Props {
  view: 'inbox' | 'my' | 'all' | 'unassigned';
  initialStatus?: string;
  categories: SupportCategory[];
  admins: SupportAdminMember[];
  savedReplies: SupportSavedReply[];
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOpenCustomer: (email: string) => void;
}

export const SupportTicketWorkspace: React.FC<Props> = ({
  view,
  initialStatus,
  categories,
  admins,
  savedReplies,
  onNotify,
  onOpenCustomer
}) => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatus || (view === 'inbox' ? 'active' : 'all'));
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupportTicketDetailResult | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showEscalationTranscript, setShowEscalationTranscript] = useState(false);

  // Composer state
  const [composerMode, setComposerMode] = useState<'public' | 'internal'>('public');
  const [sendViaEmail, setSendViaEmail] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState<OutgoingAttachment[]>([]);
  const [selectedSavedReplyId, setSelectedSavedReplyId] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Tags & modals
  const [tagDraft, setTagDraft] = useState('');
  const [rightTab, setRightTab] = useState<'details' | 'history'>('details');
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkTargetId, setLinkTargetId] = useState('');
  const [linkType, setLinkType] = useState<SupportTicketLinkType>('related');
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [closeReason, setCloseReason] = useState('');
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  useEffect(() => {
    setStatusFilter(initialStatus || (view === 'inbox' ? 'active' : 'all'));
    setPage(1);
    setSelectedIds(new Set());
  }, [view, initialStatus]);

  const loadList = async (keepSelection = true) => {
    setLoading(true);
    try {
      const res = await supportApi.listAdminTickets({
        view,
        status: statusFilter,
        priority: priorityFilter,
        category: categoryFilter,
        source: sourceFilter,
        search: search.trim() || undefined,
        page,
        pageSize: 25
      });
      setTickets(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      if (!keepSelection || (activeId && !res.items.some((t) => t.id === activeId))) {
        if (window.innerWidth >= 1024 && res.items[0]) {
          setActiveId(res.items[0].id);
        }
      }
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load tickets.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList(true);
  }, [view, statusFilter, priorityFilter, categoryFilter, sourceFilter, page]);

  const loadDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const d = await supportApi.getAdminTicketDetail(id);
      setDetail(d);
      setSendViaEmail(Boolean(d.ticket.gmailThreadId || d.ticket.source === 'email'));
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load ticket conversation.', 'error');
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (activeId) {
      loadDetail(activeId);
    } else {
      setDetail(null);
    }
  }, [activeId]);

  // Keyboard shortcuts: j/k to navigate ticket list, Escape to close modals/deselect
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        setMergeOpen(false);
        setLinkOpen(false);
        setCloseConfirmOpen(false);
        return;
      }
      if ((e.key === 'j' || e.key === 'k') && tickets.length > 0) {
        const idx = tickets.findIndex((t) => t.id === activeId);
        const nextIdx = e.key === 'j' ? Math.min(tickets.length - 1, idx + 1) : Math.max(0, idx - 1);
        if (tickets[nextIdx]) setActiveId(tickets[nextIdx].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tickets, activeId]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    loadList(false);
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkAction = async (patch: Record<string, unknown>, label: string) => {
    if (selectedIds.size === 0) return;
    try {
      const res = await supportApi.bulkUpdateTickets([...selectedIds], patch);
      onNotify(`Updated ${res.updatedCount} ticket(s) (${label}).`, 'success');
      setSelectedIds(new Set());
      await loadList(true);
      if (activeId) await loadDetail(activeId);
    } catch (err: any) {
      onNotify(err?.message || 'Bulk update failed.', 'error');
    }
  };

  const handleUpdateField = async (patch: Parameters<typeof supportApi.updateAdminTicket>[1]) => {
    if (!detail) return;
    try {
      await supportApi.updateAdminTicket(detail.ticket.id, patch);
      await loadDetail(detail.ticket.id);
      await loadList(true);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to update ticket.', 'error');
    }
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !tagDraft.trim()) return;
    const next = Array.from(new Set([...detail.ticket.tags, tagDraft.trim().toLowerCase()]));
    setTagDraft('');
    await handleUpdateField({ tags: next });
  };

  const handleRemoveTag = async (tag: string) => {
    if (!detail) return;
    await handleUpdateField({ tags: detail.ticket.tags.filter((t) => t !== tag) });
  };

  const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      const encoded = await Promise.all(files.slice(0, 5).map(fileToOutgoingAttachment));
      setAttachments((prev) => [...prev, ...encoded].slice(0, 5));
    } catch (err: any) {
      onNotify(err?.message || 'Failed to attach file.', 'error');
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !replyText.trim()) return;
    setSending(true);
    try {
      const res = await supportApi.sendAdminReply(detail.ticket.id, {
        bodyText: replyText.trim(),
        visibility: composerMode,
        sendEmail: composerMode === 'public' && sendViaEmail,
        ccEmail: ccEmail.trim() || undefined,
        idempotencyKey: `${detail.ticket.id}-${Date.now()}`,
        attachments,
        savedReplyId: selectedSavedReplyId || undefined
      });
      setReplyText('');
      setAttachments([]);
      setSelectedSavedReplyId('');
      setCcEmail('');
      if (res.emailWarning) {
        onNotify(`Saved, but email send failed: ${res.emailWarning}`, 'error');
      } else {
        onNotify(
          composerMode === 'internal'
            ? 'Private internal note saved.'
            : sendViaEmail
              ? 'Email reply sent and logged.'
              : 'Public reply posted.',
          'success'
        );
      }
      await loadDetail(detail.ticket.id);
      await loadList(true);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to send reply.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleApplySavedReply = (id: string) => {
    setSelectedSavedReplyId(id);
    const tpl = savedReplies.find((r) => r.id === id);
    if (!tpl) return;
    setReplyText((prev) => (prev ? `${prev}\n\n${tpl.bodyText}` : tpl.bodyText));
  };

  const handleMerge = async () => {
    if (!detail || !mergeTargetId.trim()) return;
    try {
      await supportApi.mergeTickets(detail.ticket.id, mergeTargetId.trim());
      setMergeOpen(false);
      setMergeTargetId('');
      onNotify('Ticket merged into target conversation.', 'success');
      await loadList(false);
    } catch (err: any) {
      onNotify(err?.message || 'Merge failed.', 'error');
    }
  };

  const handleLink = async () => {
    if (!detail || !linkTargetId.trim()) return;
    try {
      await supportApi.linkTickets(detail.ticket.id, linkTargetId.trim(), linkType);
      setLinkOpen(false);
      setLinkTargetId('');
      onNotify('Tickets linked.', 'success');
      await loadDetail(detail.ticket.id);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to link tickets.', 'error');
    }
  };

  const handleCloseTicketConfirmed = async () => {
    if (!detail) return;
    setLifecycleBusy(true);
    try {
      await supportApi.closeAdminTicket(detail.ticket.id, closeReason.trim() || undefined);
      setCloseConfirmOpen(false);
      setCloseReason('');
      onNotify(`Ticket ${detail.ticket.ticketNumber} closed.`, 'success');
      await loadDetail(detail.ticket.id);
      await loadList(true);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to close ticket.', 'error');
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleReopenTicket = async () => {
    if (!detail) return;
    setLifecycleBusy(true);
    try {
      await supportApi.reopenAdminTicket(detail.ticket.id);
      onNotify(`Ticket ${detail.ticket.ticketNumber} reopened.`, 'success');
      await loadDetail(detail.ticket.id);
      await loadList(true);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to reopen ticket.', 'error');
    } finally {
      setLifecycleBusy(false);
    }
  };

  const titleByView: Record<Props['view'], string> = {
    inbox: 'Unified Inbox',
    my: 'My Tickets',
    all: 'All Tickets',
    unassigned: 'Unassigned Queue'
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white tracking-tight">{titleByView[view]}</h2>
          <p className="text-xs text-slate-400 tabular-nums">
            {total} conversation{total === 1 ? '' : 's'} · Press j / k to step through queue
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, email, subject..."
              className="pl-8 pr-3 py-1.5 w-52 sm:w-64 rounded-lg bg-[#0F131A] border border-white/[0.08] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-slate-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[#0F131A] border border-white/[0.08] text-xs text-slate-200 focus:outline-none"
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <optgroup label="Standard groups">
              <option value="open_group">Open (new, open, active, escalated)</option>
              <option value="pending_group">Pending (waiting customer/internal)</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
              <option value="active">All active (non-closed)</option>
            </optgroup>
            <optgroup label="Detailed workflow status">
              {SUPPORT_STATUSES.map((s) => (
                <option key={s} value={s}>{statusLabel(s)}</option>
              ))}
            </optgroup>
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => { setSourceFilter(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[#0F131A] border border-white/[0.08] text-xs text-slate-200 focus:outline-none"
            aria-label="Filter by source"
          >
            <option value="all">All channels</option>
            <option value="fero_escalations">FERO escalations</option>
            <option value="human_created">Human-created</option>
            <option value="email">Email</option>
            <option value="dmca_form">DMCA notices</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[#0F131A] border border-white/[0.08] text-xs text-slate-200 focus:outline-none"
            aria-label="Filter by priority"
          >
            <option value="all">All priorities</option>
            <option value="high_group">High / Urgent / Critical</option>
            {SUPPORT_PRIORITIES.map((p) => (
              <option key={p} value={p}>{priorityLabel(p)}</option>
            ))}
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
            className="px-2.5 py-1.5 rounded-lg bg-[#0F131A] border border-white/[0.08] text-xs text-slate-200 focus:outline-none"
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>{c.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => loadList(true)}
            className="p-2 rounded-lg bg-[#0F131A] border border-white/[0.08] text-slate-300 hover:text-white cursor-pointer"
            aria-label="Refresh ticket list"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </form>
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="px-4 py-2 rounded-lg border border-white/[0.12] bg-[#141923] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-200 font-medium tabular-nums">{selectedIds.size} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => handleBulkAction({ status: 'open' }, 'open')} className="px-2.5 py-1 rounded-md border border-white/10 text-slate-200 hover:bg-white/5 cursor-pointer">Mark Open</button>
            <button type="button" onClick={() => handleBulkAction({ status: 'resolved' }, 'resolved')} className="px-2.5 py-1 rounded-md border border-white/10 text-emerald-300 hover:bg-white/5 cursor-pointer">Resolve</button>
            <button type="button" onClick={() => handleBulkAction({ priority: 'high' }, 'high priority')} className="px-2.5 py-1 rounded-md border border-white/10 text-amber-300 hover:bg-white/5 cursor-pointer">Set High</button>
            <button type="button" onClick={() => setSelectedIds(new Set())} className="px-2 py-1 text-slate-400 hover:text-white cursor-pointer">Clear</button>
          </div>
        </div>
      )}

      {/* Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border border-white/[0.08] rounded-xl overflow-hidden bg-[#0F131A] min-h-[620px]">
        {/* Left List Pane */}
        <div className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col ${activeId ? 'hidden lg:flex' : 'flex'}`}>
          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05] max-h-[660px]">
            {loading && tickets.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">Loading conversations...</div>
            ) : tickets.length === 0 ? (
              <div className="p-8 text-xs text-slate-500 text-center space-y-1">
                <p className="text-slate-300 font-medium">No tickets match this view.</p>
                <p>New requests from the Support Centre or connected Gmail mailbox appear here.</p>
              </div>
            ) : (
              tickets.map((t) => {
                const isSelected = selectedIds.has(t.id);
                const isActive = activeId === t.id;
                return (
                  <div
                    key={t.id}
                    className={`flex items-start gap-2 px-3.5 py-3 transition-colors ${
                      isActive ? 'bg-[#171D28]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSelect(t.id)}
                      className="mt-1 text-slate-500 hover:text-slate-200 cursor-pointer shrink-0"
                      aria-label={`Select ${t.ticketNumber}`}
                    >
                      {isSelected ? <CheckSquare className="w-3.5 h-3.5 text-white" /> : <Square className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveId(t.id)}
                      className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums">{t.ticketNumber}</span>
                        <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">{formatRelativeTime(t.lastMessageAt)}</span>
                      </div>
                      <p className={`text-xs truncate ${t.unreadByAdmin ? 'font-semibold text-white' : 'font-medium text-slate-200'}`}>
                        {t.subject}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {t.requesterName} · {t.requesterEmail}
                      </p>
                      <p className="text-[11px] truncate">
                        <span className={getStatusDotColor(t.status)}>{getCanonicalStatusGroup(t.status)}</span>
                        <span className="text-slate-600"> · </span>
                        <span className={getPriorityTextColor(t.priority)}>{priorityLabel(t.priority)}</span>
                        {t.source === 'fero_ai_escalation' && <span className="text-sky-300"> · FERO Escalation</span>}
                        {t.source === 'email' && <span className="text-slate-500"> · Email</span>}
                      </p>
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {totalPages > 1 && (
            <div className="px-3 py-2 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-slate-400">
              <span className="tabular-nums">Page {page} / {totalPages}</span>
              <div className="flex items-center gap-1">
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
                <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
              </div>
            </div>
          )}
        </div>

        {/* Center Conversation + Right Inspector */}
        <div className={`lg:col-span-8 flex flex-col ${activeId ? 'flex' : 'hidden lg:flex'}`}>
          {!activeId ? (
            <div className="flex-1 flex items-center justify-center p-10 text-xs text-slate-500">
              Select a ticket from the queue to view its conversation and respond.
            </div>
          ) : detailLoading || !detail ? (
            <div className="flex-1 flex items-center justify-center p-10 text-xs text-slate-500">
              {detailLoading ? 'Loading conversation...' : 'Ticket unavailable.'}
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 min-h-0">
              {/* Thread & Composer */}
              <div className="xl:col-span-8 flex flex-col min-w-0 xl:border-r border-white/[0.08]">
                <header className="px-4 py-3 border-b border-white/[0.08] flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveId(null)}
                        className="lg:hidden p-1 -ml-1 text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Back to ticket list"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-[11px] font-mono text-slate-400">{detail.ticket.ticketNumber}</span>
                      <span className={`text-[11px] ${getStatusDotColor(detail.ticket.status)}`}>
                        {statusLabel(detail.ticket.status)}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-white truncate">{detail.ticket.subject}</h3>
                    <p className="text-[11px] text-slate-400">
                      {detail.ticket.requesterName} ·{' '}
                      <button
                        type="button"
                        onClick={() => onOpenCustomer(detail.ticket.requesterEmail)}
                        className="underline hover:text-white cursor-pointer"
                      >
                        {detail.ticket.requesterEmail}
                      </button>
                      {detail.ticket.gmailThreadId ? ' · Gmail threaded' : ` · ${SUPPORT_SOURCE_LABELS[detail.ticket.source] || detail.ticket.source.replace(/_/g, ' ')}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {detail.ticket.status === 'closed' || detail.ticket.status === 'resolved' ? (
                      <button
                        type="button"
                        disabled={lifecycleBusy}
                        onClick={handleReopenTicket}
                        className="px-2.5 py-1.5 rounded-md border border-emerald-500/30 bg-emerald-950/25 text-emerald-200 hover:text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <RotateCcw className="w-3 h-3" /> Reopen
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={lifecycleBusy}
                        onClick={() => setCloseConfirmOpen(true)}
                        className="px-2.5 py-1.5 rounded-md border border-white/[0.12] text-slate-200 hover:bg-white/[0.06] text-[11px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Close
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setLinkOpen(true)}
                      className="p-1.5 rounded-md border border-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
                      title="Link related ticket"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMergeOpen(true)}
                      className="p-1.5 rounded-md border border-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
                      title="Merge duplicate ticket"
                    >
                      <Merge className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </header>

                {/* FERO Escalation Structured Context Panel */}
                {(detail.ticket.source === 'fero_ai_escalation' || detail.escalation) && (
                  <div className="mx-4 mt-3 p-3.5 rounded-xl border border-sky-500/30 bg-sky-950/20 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-sky-200 flex items-center gap-1.5">
                        <Bot className="w-3.5 h-3.5" />
                        Source: FERO AI Escalation
                      </span>
                      {detail.escalation?.consentGivenAt && (
                        <span className="text-[10px] font-mono text-sky-300/80">
                          Escalated {formatDateTime(detail.escalation.consentGivenAt)}
                        </span>
                      )}
                    </div>
                    {detail.escalation ? (
                      <div className="space-y-1.5 text-[11px] text-slate-200">
                        <p><strong className="text-white">Original request:</strong> {detail.escalation.customerProblem}</p>
                        <p><strong className="text-white">AI summary:</strong> {detail.escalation.aiUnderstanding}</p>
                        <p><strong className="text-white">Escalation reason:</strong> {detail.escalation.escalationReason}</p>
                        <p><strong className="text-white">Steps attempted:</strong> {detail.escalation.stepsAttempted.join('; ')}</p>
                        {detail.escalation.errorDetails && (
                          <p><strong className="text-white">Errors / details:</strong> {detail.escalation.errorDetails}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowEscalationTranscript((v) => !v)}
                          className="text-sky-300 hover:text-white inline-flex items-center gap-1 cursor-pointer pt-1"
                        >
                          {showEscalationTranscript ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          <span>{showEscalationTranscript ? 'Hide FERO transcript' : 'View FERO transcript'}</span>
                        </button>
                        {showEscalationTranscript && (
                          <pre className="mt-1 p-2.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-[10px] font-mono text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto">
                            {detail.escalation.conversationContext}
                          </pre>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-300 whitespace-pre-wrap">
                        {detail.ticket.escalationSummary || 'Escalated from FERO AI Support.'}
                      </p>
                    )}
                  </div>
                )}

                {/* Messages */}
                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 max-h-[380px]">
                  {detail.messages.map((msg) => {
                    const isInternal = msg.visibility === 'internal';
                    const isAdmin = msg.senderType === 'admin';
                    const isAi = msg.senderType === 'fero_ai';
                    const msgAtts = detail.attachments.filter((a) => a.messageId === msg.id);
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-lg p-3.5 border text-xs space-y-2 ${
                          isInternal
                            ? 'bg-amber-950/20 border-amber-500/25'
                            : isAi
                              ? 'bg-sky-950/20 border-sky-500/25'
                              : isAdmin
                                ? 'bg-[#141A24] border-emerald-500/20'
                                : 'bg-[#0B0F15] border-white/[0.06]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2 font-medium">
                            {isInternal && <Lock className="w-3 h-3 text-amber-400" />}
                            {isAi && <Bot className="w-3 h-3 text-sky-300" />}
                            {isAdmin && !isInternal && <Headphones className="w-3 h-3 text-emerald-300" />}
                            <span className={isInternal ? 'text-amber-300' : isAi ? 'text-sky-200' : 'text-white'}>{msg.senderName}</span>
                            <span className="text-slate-500 font-normal">
                              {isInternal
                                ? 'Internal Note (private)'
                                : isAi
                                  ? 'FERO AI Context'
                                  : isAdmin
                                    ? msg.channel === 'email'
                                      ? `Human Agent · Email (${msg.deliveryStatus})`
                                      : 'Human Support Agent'
                                    : msg.senderType}
                            </span>
                          </div>
                          <span className="text-slate-500 font-mono">{formatDateTime(msg.createdAt)}</span>
                        </div>
                        <p className="text-slate-200 whitespace-pre-wrap leading-relaxed break-words">{msg.bodyText}</p>
                        {msg.deliveryError && (
                          <p className="text-[11px] text-rose-400">Delivery error: {msg.deliveryError}</p>
                        )}
                        {msgAtts.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {msgAtts.map((att) => (
                              <a
                                key={att.id}
                                href={att.signedUrl || '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.08] bg-black/30 text-[11px] text-slate-300 hover:text-white"
                              >
                                <Paperclip className="w-3 h-3" />
                                <span className="truncate max-w-[160px]">{att.originalFilename}</span>
                                <span className="text-slate-500">{formatBytes(att.sizeBytes)}</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Composer */}
                <form onSubmit={handleSendReply} className="border-t border-white/[0.08] p-3.5 space-y-2.5 bg-[#0C1016]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-xs">
                      <button
                        type="button"
                        onClick={() => setComposerMode('public')}
                        className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                          composerMode === 'public' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Public Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => setComposerMode('internal')}
                        className={`px-2.5 py-1 rounded-md font-medium cursor-pointer flex items-center gap-1 ${
                          composerMode === 'internal' ? 'bg-amber-400/20 text-amber-200 border border-amber-400/30' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Lock className="w-3 h-3" /> Internal Note
                      </button>
                    </div>

                    {composerMode === 'public' && (
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sendViaEmail}
                          onChange={(e) => setSendViaEmail(e.target.checked)}
                          className="rounded"
                        />
                        <Mail className="w-3 h-3 text-slate-400" />
                        <span>
                          Send via Gmail{' '}
                          <span className={detail.ticket.emailOptIn || detail.ticket.source === 'email' ? 'text-emerald-400' : 'text-slate-500'}>
                            ({detail.ticket.emailOptIn || detail.ticket.source === 'email' ? 'opted in' : 'in-app preferred'})
                          </span>
                        </span>
                      </label>
                    )}
                  </div>

                  {composerMode === 'public' && sendViaEmail && (
                    <input
                      type="text"
                      value={ccEmail}
                      onChange={(e) => setCcEmail(e.target.value)}
                      placeholder="Optional CC email(s), comma-separated"
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#090C12] border border-white/[0.08] text-xs text-white placeholder:text-slate-600 focus:outline-none"
                    />
                  )}

                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={
                      composerMode === 'internal'
                        ? 'Add a private note visible only to ULTRA+ administrators...'
                        : 'Write a response to the customer...'
                    }
                    className={`w-full p-2.5 rounded-lg border text-xs text-white placeholder:text-slate-500 focus:outline-none resize-none ${
                      composerMode === 'internal'
                        ? 'bg-amber-950/15 border-amber-500/30'
                        : 'bg-[#090C12] border-white/[0.08] focus:border-slate-500'
                    }`}
                  />

                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {attachments.map((att, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.06] text-[11px] text-slate-300">
                          {att.filename}
                          <button type="button" onClick={() => setAttachments((p) => p.filter((_, i) => i !== idx))} className="text-slate-500 hover:text-white cursor-pointer">
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input ref={fileRef} type="file" multiple className="hidden" onChange={handlePickFiles} />
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="p-1.5 rounded-md border border-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Attach files"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                      </button>

                      {savedReplies.length > 0 && (
                        <select
                          value={selectedSavedReplyId}
                          onChange={(e) => handleApplySavedReply(e.target.value)}
                          className="px-2 py-1 rounded-md bg-[#090C12] border border-white/[0.08] text-[11px] text-slate-300 max-w-[170px]"
                          aria-label="Insert saved reply"
                        >
                          <option value="">Insert saved reply...</option>
                          {savedReplies.filter((r) => r.isActive).map((r) => (
                            <option key={r.id} value={r.id}>{r.title}</option>
                          ))}
                        </select>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={sending || !replyText.trim()}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 flex items-center gap-1.5 ${
                        composerMode === 'internal'
                          ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : 'bg-white text-slate-950 hover:bg-slate-200'
                      }`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sending ? 'Sending...' : composerMode === 'internal' ? 'Save Note' : sendViaEmail ? 'Send Email' : 'Send Reply'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Right Details / Audit Inspector */}
              <aside className="xl:col-span-4 flex flex-col bg-[#0C1016] text-xs">
                <div className="flex border-b border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setRightTab('details')}
                    className={`flex-1 py-2.5 text-[11px] font-medium cursor-pointer ${
                      rightTab === 'details' ? 'text-white border-b border-white' : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('history')}
                    className={`flex-1 py-2.5 text-[11px] font-medium cursor-pointer ${
                      rightTab === 'history' ? 'text-white border-b border-white' : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    Audit ({detail.events.length})
                  </button>
                </div>

                {rightTab === 'details' ? (
                  <div className="p-4 space-y-4 overflow-y-auto max-h-[580px]">
                    <div className="space-y-2.5">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-500">Status</span>
                        <select
                          value={detail.ticket.status}
                          onChange={(e) => handleUpdateField({ status: e.target.value as SupportTicketStatus })}
                          className="w-full px-2.5 py-1.5 rounded-md bg-[#090C12] border border-white/[0.08] text-xs text-white"
                        >
                          {SUPPORT_STATUSES.map((s) => (
                            <option key={s} value={s}>{statusLabel(s)}</option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-500">Priority</span>
                        <select
                          value={detail.ticket.priority}
                          onChange={(e) => handleUpdateField({ priority: e.target.value as SupportTicketPriority })}
                          className="w-full px-2.5 py-1.5 rounded-md bg-[#090C12] border border-white/[0.08] text-xs text-white"
                        >
                          {SUPPORT_PRIORITIES.map((p) => (
                            <option key={p} value={p}>{priorityLabel(p)}</option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-500">Category</span>
                        <select
                          value={detail.ticket.categorySlug}
                          onChange={(e) => handleUpdateField({ categorySlug: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-md bg-[#090C12] border border-white/[0.08] text-xs text-white"
                        >
                          {categories.map((c) => (
                            <option key={c.slug} value={c.slug}>{c.name}</option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-500">Assignee</span>
                        <select
                          value={detail.ticket.assigneeEmail || ''}
                          onChange={(e) => {
                            const val = e.target.value || null;
                            const found = admins.find((a) => a.email === val);
                            handleUpdateField({ assigneeEmail: val, assigneeName: found?.displayName || null });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-md bg-[#090C12] border border-white/[0.08] text-xs text-white"
                        >
                          <option value="">Unassigned</option>
                          {admins.filter((a) => a.isActive).map((a) => (
                            <option key={a.email} value={a.email}>{a.displayName} ({a.email})</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {/* Tags */}
                    <div className="pt-3 border-t border-white/[0.06] space-y-2">
                      <span className="text-[11px] text-slate-500 flex items-center gap-1"><Tag className="w-3 h-3" /> Tags</span>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.ticket.tags.map((tag) => (
                          <span key={tag} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.06] text-[11px] text-slate-300">
                            {tag}
                            <button type="button" onClick={() => handleRemoveTag(tag)} className="text-slate-500 hover:text-white cursor-pointer">
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <form onSubmit={handleAddTag} className="flex gap-1.5">
                        <input
                          type="text"
                          value={tagDraft}
                          onChange={(e) => setTagDraft(e.target.value)}
                          placeholder="Add tag..."
                          className="flex-1 px-2 py-1 rounded-md bg-[#090C12] border border-white/[0.08] text-[11px] text-white"
                        />
                        <button type="submit" className="px-2.5 py-1 rounded-md border border-white/10 text-[11px] text-slate-200 hover:bg-white/5 cursor-pointer">Add</button>
                      </form>
                    </div>

                    {/* Linked Tickets */}
                    {detail.links.length > 0 && (
                      <div className="pt-3 border-t border-white/[0.06] space-y-1.5">
                        <span className="text-[11px] text-slate-500">Linked Tickets</span>
                        {detail.links.map((lk) => (
                          <div key={lk.id} className="flex items-center justify-between gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setActiveId(lk.linkedTicketId)}
                              className="text-slate-300 hover:text-white underline truncate cursor-pointer"
                            >
                              {lk.linkedTicketNumber || lk.linkedTicketId.slice(0, 8)} · {lk.linkType}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await supportApi.unlinkTicket(detail.ticket.id, lk.id);
                                await loadDetail(detail.ticket.id);
                              }}
                              className="text-slate-500 hover:text-rose-400 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Customer Context */}
                    <div className="pt-3 border-t border-white/[0.06] space-y-1.5">
                      <span className="text-[11px] text-slate-500 flex items-center gap-1"><User className="w-3 h-3" /> Customer</span>
                      <p className="text-slate-200 font-medium">{detail.ticket.requesterName}</p>
                      <p className="text-slate-400 break-all">{detail.ticket.requesterEmail}</p>
                      <p className="text-[11px] text-slate-500">
                        {detail.ticket.requesterVerified ? 'Verified account' : 'Guest / unverified'}
                        {detail.customer ? ` · ${detail.customer.ticketCount} total tickets` : ''}
                      </p>
                      {detail.ticket.csatScore && (
                        <p className="text-[11px] text-emerald-400">CSAT: {detail.ticket.csatScore}/5</p>
                      )}
                      {detail.ticket.contentRef && (
                        <p className="text-[11px] text-slate-400">Ref: {detail.ticket.contentRef}</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 space-y-3 overflow-y-auto max-h-[580px]">
                    {detail.events.map((ev) => (
                      <div key={ev.id} className="space-y-0.5 border-b border-white/[0.04] pb-2.5">
                        <p className="text-slate-300">{ev.summary}</p>
                        <p className="text-[10px] text-slate-500 font-mono">
                          {ev.actorEmail} · {formatDateTime(ev.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      </div>

      {/* Merge Modal */}
      {mergeOpen && detail && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-white/[0.1] bg-[#0F131A] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Merge {detail.ticket.ticketNumber} into another ticket</h3>
            <p className="text-xs text-slate-400">This closes {detail.ticket.ticketNumber} and marks it as a duplicate of the target ticket.</p>
            <input
              type="text"
              value={mergeTargetId}
              onChange={(e) => setMergeTargetId(e.target.value)}
              placeholder="Paste target ticket UUID"
              className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white font-mono"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMergeOpen(false)} className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleMerge} className="px-3.5 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer">Confirm Merge</button>
            </div>
          </div>
        </div>
      )}

      {/* Link Modal */}
      {linkOpen && detail && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-white/[0.1] bg-[#0F131A] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Link Related Ticket</h3>
            <select
              value={linkType}
              onChange={(e) => setLinkType(e.target.value as SupportTicketLinkType)}
              className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
            >
              <option value="related">Related</option>
              <option value="duplicate">Duplicate</option>
              <option value="follow_up">Follow-up</option>
              <option value="blocked_by">Blocked by</option>
            </select>
            <input
              type="text"
              value={linkTargetId}
              onChange={(e) => setLinkTargetId(e.target.value)}
              placeholder="Paste related ticket UUID"
              className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white font-mono"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLinkOpen(false)} className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" onClick={handleLink} className="px-3.5 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer">Link Ticket</button>
            </div>
          </div>
        </div>
      )}
      {/* Close Ticket Confirmation Modal */}
      {closeConfirmOpen && detail && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-white/[0.1] bg-[#0F131A] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Close ticket {detail.ticket.ticketNumber}?</h3>
            <p className="text-xs text-slate-400">
              All messages and history will be preserved. Both you and the customer can reopen this ticket later if needed.
            </p>
            <input
              type="text"
              value={closeReason}
              onChange={(e) => setCloseReason(e.target.value)}
              placeholder="Optional closing note..."
              className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCloseConfirmOpen(false)} className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-300 cursor-pointer">Cancel</button>
              <button
                type="button"
                disabled={lifecycleBusy}
                onClick={handleCloseTicketConfirmed}
                className="px-3.5 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {lifecycleBusy ? 'Closing...' : 'Confirm Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
