// Secondary Admin Support Desk Views:
// Customers, Knowledge Base CRUD, Saved Replies, Deterministic Automation, and Settings.

import React, { useEffect, useState } from 'react';
import { Play, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { supportApi } from '../../../services/supportService';
import {
  SUPPORT_PRIORITIES,
  type AutomationTrigger,
  type SupportAdminMember,
  type SupportAutomationRule,
  type SupportCategory,
  type SupportCustomerProfile,
  type SupportKbArticle,
  type SupportSavedReply,
  type SupportSettings,
  type SupportTicket,
  type SupportTicketPriority
} from '../../../types/support';
import { formatDateTime, formatRelativeTime, statusLabel } from './SupportCharts';

interface NotifyFn {
  (msg: string, type?: 'success' | 'error' | 'info'): void;
}

// ---------------------------------------------------------------------------
// 1. Customers Directory & Profile Drawer
// ---------------------------------------------------------------------------
export const SupportCustomersView: React.FC<{
  initialEmail?: string | null;
  onNotify: NotifyFn;
}> = ({ initialEmail, onNotify }) => {
  const [customers, setCustomers] = useState<SupportCustomerProfile[]>([]);
  const [search, setSearch] = useState('');
  const [selectedEmail, setSelectedEmail] = useState<string | null>(initialEmail || null);
  const [detail, setDetail] = useState<{ profile: SupportCustomerProfile | null; tickets: SupportTicket[] } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [tagsDraft, setTagsDraft] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (q?: string) => {
    setLoading(true);
    try {
      const list = await supportApi.listCustomers(q);
      setCustomers(list);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load customers.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (initialEmail) setSelectedEmail(initialEmail);
  }, [initialEmail]);

  useEffect(() => {
    if (!selectedEmail) {
      setDetail(null);
      return;
    }
    supportApi
      .getCustomerDetail(selectedEmail)
      .then((d) => {
        setDetail(d);
        setTagsDraft((d.profile?.tags || []).join(', '));
      })
      .catch((err) => onNotify(err?.message || 'Failed to load customer.', 'error'));
  }, [selectedEmail]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmail || !noteDraft.trim()) return;
    try {
      await supportApi.addCustomerNote(selectedEmail, noteDraft.trim(), detail?.profile?.userId);
      setNoteDraft('');
      const refreshed = await supportApi.getCustomerDetail(selectedEmail);
      setDetail(refreshed);
      onNotify('Internal customer note saved.', 'success');
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save note.', 'error');
    }
  };

  const handleSaveTags = async () => {
    if (!selectedEmail) return;
    try {
      const tags = tagsDraft.split(',').map((t) => t.trim()).filter(Boolean);
      await supportApi.setCustomerTags(selectedEmail, tags);
      const refreshed = await supportApi.getCustomerDetail(selectedEmail);
      setDetail(refreshed);
      onNotify('Customer tags updated.', 'success');
    } catch (err: any) {
      onNotify(err?.message || 'Failed to update tags.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Customers</h2>
          <p className="text-xs text-slate-400">Support history, verification state, and private team notes.</p>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); load(search); }} className="flex gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by email or name..."
            className="px-3 py-1.5 rounded-lg bg-[#0F131A] border border-white/[0.08] text-xs text-white"
          />
          <button type="submit" className="px-3 py-1.5 rounded-lg border border-white/[0.08] text-xs text-slate-200 cursor-pointer">Search</button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 border border-white/[0.08] rounded-xl bg-[#0F131A] overflow-hidden min-h-[460px]">
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-white/[0.08] divide-y divide-white/[0.05] max-h-[560px] overflow-y-auto">
          {loading ? (
            <p className="p-6 text-xs text-slate-500 text-center">Loading customers...</p>
          ) : customers.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">No customer records yet.</p>
          ) : (
            customers.map((c) => (
              <button
                key={c.email}
                type="button"
                onClick={() => setSelectedEmail(c.email)}
                className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                  selectedEmail === c.email ? 'bg-[#171D28]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <p className="text-xs font-medium text-white truncate">{c.displayName}</p>
                <p className="text-[11px] text-slate-400 truncate">{c.email}</p>
                <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  {c.ticketCount} ticket{c.ticketCount === 1 ? '' : 's'} · {c.openTicketCount} open · {formatRelativeTime(c.lastContactAt)}
                </p>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-7 p-5 space-y-5">
          {!detail ? (
            <p className="text-xs text-slate-500">Select a customer to view ticket history and internal notes.</p>
          ) : (
            <>
              <div>
                <h3 className="text-sm font-semibold text-white">{detail.profile?.displayName || selectedEmail}</h3>
                <p className="text-xs text-slate-400 font-mono">{selectedEmail}</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {detail.profile?.verified ? 'Verified ULTRA+ Account' : 'Guest / unverified email'}
                  {detail.profile?.averageCsat ? ` · Avg CSAT ${detail.profile.averageCsat}/5` : ''}
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] text-slate-500">Internal Tags (comma-separated)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tagsDraft}
                    onChange={(e) => setTagsDraft(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
                  />
                  <button type="button" onClick={handleSaveTags} className="px-3 py-1.5 rounded-lg border border-white/[0.08] text-xs text-slate-200 cursor-pointer">Save</button>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <h4 className="text-xs font-semibold text-white">Private Internal Notes</h4>
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    type="text"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Add internal note about this customer..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
                  />
                  <button type="submit" className="px-3 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer">Add</button>
                </form>
                <div className="space-y-2 pt-1">
                  {(detail.profile?.notes || []).map((n) => (
                    <div key={n.id} className="p-2.5 rounded-lg bg-amber-950/15 border border-amber-500/20 text-xs space-y-1">
                      <p className="text-slate-200">{n.noteText}</p>
                      <p className="text-[10px] text-slate-500 font-mono">{n.createdByEmail} · {formatDateTime(n.createdAt)}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                <h4 className="text-xs font-semibold text-white">Ticket History ({detail.tickets.length})</h4>
                <div className="divide-y divide-white/[0.05]">
                  {detail.tickets.map((t) => (
                    <div key={t.id} className="py-2 flex items-center justify-between text-xs gap-2">
                      <span className="text-slate-200 truncate">{t.ticketNumber} · {t.subject}</span>
                      <span className="text-slate-400 shrink-0">{statusLabel(t.status)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Knowledge Base CRUD View
// ---------------------------------------------------------------------------
export const SupportKbAdminView: React.FC<{ onNotify: NotifyFn }> = ({ onNotify }) => {
  const [articles, setArticles] = useState<SupportKbArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<SupportKbArticle> | null>(null);
  const [tagsText, setTagsText] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      setArticles(await supportApi.listKbArticles());
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load Knowledge Base articles.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.title?.trim() || !editing?.content?.trim()) return;
    const tags = tagsText.split(',').map((t) => t.trim()).filter(Boolean);
    try {
      if (editing.id) {
        await supportApi.updateKbArticle(editing.id, { ...editing, tags });
        onNotify('Article updated.', 'success');
      } else {
        await supportApi.createKbArticle({
          title: editing.title.trim(),
          category: editing.category || 'general',
          summary: editing.summary || editing.title.trim(),
          content: editing.content.trim(),
          tags,
          isPublished: editing.isPublished !== false,
          isFeatured: Boolean(editing.isFeatured)
        });
        onNotify('Article created.', 'success');
      }
      setEditing(null);
      await load();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save article.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Knowledge Base</h2>
          <p className="text-xs text-slate-400">Published articles appear directly in the public Support Centre.</p>
        </div>
        <button
          type="button"
          onClick={() => { setEditing({ title: '', category: 'general', summary: '', content: '', isPublished: true }); setTagsText(''); }}
          className="px-3.5 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> New Article
        </button>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="p-5 rounded-xl border border-white/[0.1] bg-[#0F131A] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={editing.title || ''}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="Article title"
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
            />
            <input
              type="text"
              value={editing.category || 'general'}
              onChange={(e) => setEditing({ ...editing, category: e.target.value })}
              placeholder="Category slug"
              className="px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
            />
          </div>
          <input
            type="text"
            value={editing.summary || ''}
            onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
            placeholder="Short summary for search results"
            className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
          />
          <textarea
            rows={6}
            required
            value={editing.content || ''}
            onChange={(e) => setEditing({ ...editing, content: e.target.value })}
            placeholder="Write clear troubleshooting steps or guidance..."
            className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white font-mono"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Tags (comma-separated)"
              className="px-3 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
            />
            <div className="flex items-center gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={editing.isPublished !== false} onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })} />
                Published
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={Boolean(editing.isFeatured)} onChange={(e) => setEditing({ ...editing, isFeatured: e.target.checked })} />
                Featured
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-300 cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer flex items-center gap-1.5"><Save className="w-3.5 h-3.5" /> Save</button>
            </div>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-white/[0.08] bg-[#0F131A] divide-y divide-white/[0.05]">
        {loading ? (
          <p className="p-6 text-xs text-slate-500 text-center">Loading articles...</p>
        ) : articles.length === 0 ? (
          <p className="p-8 text-xs text-slate-500 text-center">No Knowledge Base articles created yet.</p>
        ) : (
          articles.map((a) => (
            <div key={a.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-white truncate">{a.title}</p>
                <p className="text-[11px] text-slate-400">
                  {a.category} · {a.isPublished ? 'Published' : 'Draft'} · {a.viewCount} views · {a.helpfulCount} helpful / {a.unhelpfulCount} not helpful
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setEditing(a); setTagsText(a.tags.join(', ')); }}
                  className="px-3 py-1 rounded-md border border-white/[0.08] text-xs text-slate-200 cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await supportApi.deleteKbArticle(a.id);
                    onNotify('Article deleted.', 'info');
                    await load();
                  }}
                  className="p-1.5 rounded-md border border-white/[0.08] text-slate-400 hover:text-rose-400 cursor-pointer"
                  aria-label={`Delete ${a.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. Saved Replies CRUD View
// ---------------------------------------------------------------------------
export const SupportSavedRepliesView: React.FC<{
  replies: SupportSavedReply[];
  onRefresh: () => void;
  onNotify: NotifyFn;
}> = ({ replies, onRefresh, onNotify }) => {
  const [title, setTitle] = useState('');
  const [shortcut, setShortcut] = useState('');
  const [bodyText, setBodyText] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !bodyText.trim()) return;
    try {
      await supportApi.createSavedReply({ title: title.trim(), shortcut: shortcut.trim() || null, bodyText: bodyText.trim(), isActive: true });
      setTitle(''); setShortcut(''); setBodyText('');
      onNotify('Saved reply created.', 'success');
      onRefresh();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to save reply.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">Saved Replies</h2>
        <p className="text-xs text-slate-400">Reusable templates available directly in the ticket reply composer.</p>
      </div>

      <form onSubmit={handleCreate} className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Template title" className="sm:col-span-2 px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
          <input type="text" value={shortcut} onChange={(e) => setShortcut(e.target.value)} placeholder="Shortcut (e.g. playback)" className="px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white font-mono" />
        </div>
        <textarea rows={3} required value={bodyText} onChange={(e) => setBodyText(e.target.value)} placeholder="Response body..." className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
        <button type="submit" className="px-4 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer">Save Reply Template</button>
      </form>

      <div className="rounded-xl border border-white/[0.08] bg-[#0F131A] divide-y divide-white/[0.05]">
        {replies.length === 0 ? (
          <p className="p-8 text-xs text-slate-500 text-center">No saved replies created yet.</p>
        ) : (
          replies.map((r) => (
            <div key={r.id} className="p-4 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-white">
                  {r.title} {r.shortcut && <span className="text-slate-500 font-mono">/{r.shortcut}</span>}
                </p>
                <p className="text-xs text-slate-400 whitespace-pre-wrap">{r.bodyText}</p>
                <p className="text-[10px] text-slate-600 tabular-nums">Used {r.usageCount} time{r.usageCount === 1 ? '' : 's'}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await supportApi.deleteSavedReply(r.id);
                  onNotify('Saved reply removed.', 'info');
                  onRefresh();
                }}
                className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                aria-label={`Delete ${r.title}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. Automation Rules View (deterministic + dry-run preview)
// ---------------------------------------------------------------------------
export const SupportAutomationView: React.FC<{ onNotify: NotifyFn }> = ({ onNotify }) => {
  const [rules, setRules] = useState<SupportAutomationRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [drySubject, setDrySubject] = useState('Urgent DMCA copyright takedown notice');
  const [dryTrigger, setDryTrigger] = useState<AutomationTrigger>('ticket_created');
  const [dryResult, setDryResult] = useState<{ matchedRuleNames: string[]; events: string[] } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setRules(await supportApi.listAutomationRules());
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load automation rules.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSeed = async () => {
    try {
      const res = await supportApi.seedDefaultRules();
      setRules(res.rules);
      onNotify(`Added ${res.added} recommended automation rule(s).`, 'success');
    } catch (err: any) {
      onNotify(err?.message || 'Failed to add default rules.', 'error');
    }
  };

  const handleDryRun = async () => {
    try {
      const res = await supportApi.dryRunAutomation({ trigger: dryTrigger, subject: drySubject, body: drySubject });
      setDryResult(res);
    } catch (err: any) {
      onNotify(err?.message || 'Dry-run failed.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Automation Rules</h2>
          <p className="text-xs text-slate-400">Deterministic, reversible workflow rules. No AI dependency required.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleSeed} className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#0F131A] text-xs text-slate-200 hover:bg-white/[0.05] cursor-pointer">
            Add Recommended Rules
          </button>
          <button type="button" onClick={load} className="p-2 rounded-lg border border-white/[0.08] bg-[#0F131A] text-slate-300 cursor-pointer" aria-label="Refresh rules">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-[#0F131A] divide-y divide-white/[0.05]">
        {rules.length === 0 ? (
          <p className="p-8 text-xs text-slate-500 text-center">No custom automation rules configured. Click &quot;Add Recommended Rules&quot; to seed safe defaults.</p>
        ) : (
          rules.map((r) => (
            <div key={r.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-white">{r.name}</p>
                <p className="text-[11px] text-slate-400">{r.description}</p>
                <p className="text-[10px] text-slate-500 font-mono">
                  Trigger: {r.trigger} · Order: {r.priorityOrder} · Triggered {r.triggerCount}x
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await supportApi.updateAutomationRule(r.id, { isEnabled: !r.isEnabled });
                    await load();
                  }}
                  className={`px-3 py-1 rounded-md text-[11px] font-medium cursor-pointer border ${
                    r.isEnabled ? 'border-emerald-500/30 text-emerald-300' : 'border-white/10 text-slate-500'
                  }`}
                >
                  {r.isEnabled ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await supportApi.deleteAutomationRule(r.id);
                    await load();
                  }}
                  className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                  aria-label={`Delete ${r.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Dry-run simulator */}
      <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
        <h3 className="text-sm font-semibold text-white">Rule Simulator (Dry Run)</h3>
        <div className="flex flex-wrap gap-2">
          <select
            value={dryTrigger}
            onChange={(e) => setDryTrigger(e.target.value as AutomationTrigger)}
            className="px-2.5 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
          >
            <option value="ticket_created">ticket_created</option>
            <option value="customer_replied">customer_replied</option>
            <option value="sla_check">sla_check</option>
          </select>
          <input
            type="text"
            value={drySubject}
            onChange={(e) => setDrySubject(e.target.value)}
            placeholder="Sample subject or message..."
            className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white"
          />
          <button type="button" onClick={handleDryRun} className="px-3.5 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <Play className="w-3 h-3" /> Test Rules
          </button>
        </div>
        {dryResult && (
          <div className="p-3 rounded-lg bg-[#090C12] border border-white/[0.06] text-xs space-y-1">
            <p className="text-slate-300">Matched: {dryResult.matchedRuleNames.length > 0 ? dryResult.matchedRuleNames.join(', ') : 'None'}</p>
            {dryResult.events.map((ev, i) => (
              <p key={i} className="text-slate-500">· {ev}</p>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. Settings, Categories CRUD & Team Roster
// ---------------------------------------------------------------------------
export const SupportSettingsView: React.FC<{
  onNotify: NotifyFn;
  onUpdated: () => void;
}> = ({ onNotify, onUpdated }) => {
  const [settings, setSettings] = useState<SupportSettings | null>(null);
  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [admins, setAdmins] = useState<SupportAdminMember[]>([]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');

  const load = async () => {
    try {
      const b = await supportApi.getSettingsBundle();
      setSettings(b.settings);
      setCategories(b.categories);
      setAdmins(b.admins);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load settings.', 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (!settings) {
    return <p className="text-xs text-slate-500 p-6">Loading Support Desk settings...</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-white">Support Desk Settings</h2>
        <p className="text-xs text-slate-400">Operational SLA targets, attachment limits, categories, and team access.</p>
      </div>

      <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-4">
        <h3 className="text-sm font-semibold text-white">General & Notifications</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1">
            <span className="text-slate-500">Dedicated Support Mailbox</span>
            <p className="font-mono text-white px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08]">{settings.supportInboxEmail}</p>
          </div>
          <label className="space-y-1 block">
            <span className="text-slate-500">Max Attachment Size (MB)</span>
            <input
              type="number"
              min={1}
              max={25}
              value={Math.round(settings.maxAttachmentBytes / (1024 * 1024))}
              onChange={(e) => setSettings({ ...settings, maxAttachmentBytes: Number(e.target.value || 10) * 1024 * 1024 })}
              className="w-full px-3 py-2 rounded-lg bg-[#090C12] border border-white/[0.08] text-white"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={settings.notifyAdminsOnNewTicket} onChange={(e) => setSettings({ ...settings, notifyAdminsOnNewTicket: e.target.checked })} />
            Notify admins on new tickets
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={settings.notifyAdminsOnCustomerReply} onChange={(e) => setSettings({ ...settings, notifyAdminsOnCustomerReply: e.target.checked })} />
            Notify admins on customer replies
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={settings.notifyCustomersOnReply} onChange={(e) => setSettings({ ...settings, notifyCustomersOnReply: e.target.checked })} />
            Notify customers when admins reply
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={settings.autoReplyEnabled} onChange={(e) => setSettings({ ...settings, autoReplyEnabled: e.target.checked })} />
            Enable automatic acknowledgement message
          </label>
        </div>

        <div className="pt-2 border-t border-white/[0.06] space-y-2">
          <p className="text-xs font-medium text-slate-300">First-Response SLA Targets (minutes)</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {SUPPORT_PRIORITIES.map((p) => (
              <label key={p} className="space-y-1 text-[11px] text-slate-500">
                <span className="capitalize">{p}</span>
                <input
                  type="number"
                  min={5}
                  value={settings.slaFirstResponseMinutes[p]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      slaFirstResponseMinutes: {
                        ...settings.slaFirstResponseMinutes,
                        [p]: Number(e.target.value || 60)
                      }
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[#090C12] border border-white/[0.08] text-xs text-white font-mono"
                />
              </label>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={async () => {
            try {
              await supportApi.updateSettings(settings);
              onNotify('Support settings saved.', 'success');
              onUpdated();
            } catch (err: any) {
              onNotify(err?.message || 'Failed to save settings.', 'error');
            }
          }}
          className="px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer"
        >
          Save Operational Settings
        </button>
      </section>

      {/* Categories CRUD */}
      <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
        <h3 className="text-sm font-semibold text-white">Support Categories ({categories.length})</h3>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newCatName.trim() || !newCatSlug.trim()) return;
            await supportApi.upsertCategory({
              name: newCatName.trim(),
              slug: newCatSlug.trim(),
              defaultPriority: 'normal' as SupportTicketPriority
            });
            setNewCatName(''); setNewCatSlug('');
            await load(); onUpdated();
            onNotify('Category added.', 'success');
          }}
          className="flex flex-wrap gap-2"
        >
          <input value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="Category name" className="px-3 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
          <input value={newCatSlug} onChange={(e) => setNewCatSlug(e.target.value)} placeholder="slug (e.g. mobile_app)" className="px-3 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white font-mono" />
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer">Add Category</button>
        </form>
        <div className="divide-y divide-white/[0.05] text-xs">
          {categories.map((c) => (
            <div key={c.id} className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-200">{c.name} <span className="text-slate-500 font-mono">({c.slug})</span></span>
              <span className="text-slate-500 capitalize">{c.defaultPriority}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Admin Roster */}
      <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
        <h3 className="text-sm font-semibold text-white">Support Team Access</h3>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newAdminEmail.includes('@')) return;
            await supportApi.upsertAdmin({ email: newAdminEmail.trim(), displayName: newAdminName.trim() || 'Support Agent', role: 'agent', isActive: true });
            setNewAdminEmail(''); setNewAdminName('');
            await load(); onUpdated();
            onNotify('Team member added.', 'success');
          }}
          className="flex flex-wrap gap-2"
        >
          <input value={newAdminEmail} onChange={(e) => setNewAdminEmail(e.target.value)} placeholder="agent@example.com" className="px-3 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
          <input value={newAdminName} onChange={(e) => setNewAdminName(e.target.value)} placeholder="Display name" className="px-3 py-1.5 rounded-lg bg-[#090C12] border border-white/[0.08] text-xs text-white" />
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer">Add Agent</button>
        </form>
        <div className="divide-y divide-white/[0.05] text-xs">
          {admins.map((a) => (
            <div key={a.id} className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-200">{a.displayName} · <span className="text-slate-400 font-mono">{a.email}</span></span>
              <div className="flex items-center gap-3">
                <span className="text-slate-500 capitalize">{a.role}</span>
                {a.role !== 'owner' && (
                  <button
                    type="button"
                    onClick={async () => { await supportApi.deleteAdmin(a.id); await load(); onUpdated(); }}
                    className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    aria-label={`Remove ${a.email}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
