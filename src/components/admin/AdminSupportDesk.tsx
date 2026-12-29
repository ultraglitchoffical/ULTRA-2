// ULTRA+ Support Desk — Rebuilt 12-View Administrative Workspace
// Clean obsidian SaaS design, hairline borders, tabular numerals, zero fake metrics, zero window.alert().

import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Mail,
  Menu,
  MessageSquareText,
  Settings,
  UserCheck,
  Users,
  Workflow,
  X,
  Zap
} from 'lucide-react';
import { supportApi } from '../../services/supportService';
import type {
  SupportAdminMember,
  SupportCategory,
  SupportNotification,
  SupportSavedReply
} from '../../types/support';
import { SupportEmailView } from './support/SupportEmailView';
import { SupportOverviewView } from './support/SupportOverviewView';
import {
  SupportAutomationView,
  SupportCustomersView,
  SupportKbAdminView,
  SupportSavedRepliesView,
  SupportSettingsView
} from './support/SupportSecondaryViews';
import { SupportTicketWorkspace } from './support/SupportTicketWorkspace';
import { formatRelativeTime } from './support/SupportCharts';

type NavKey =
  | 'overview'
  | 'inbox'
  | 'my'
  | 'all'
  | 'unassigned'
  | 'email'
  | 'customers'
  | 'kb'
  | 'saved_replies'
  | 'reports'
  | 'automation'
  | 'settings';

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'inbox', label: 'Inbox', icon: Inbox },
  { key: 'my', label: 'My Tickets', icon: UserCheck },
  { key: 'all', label: 'All Tickets', icon: ListChecks },
  { key: 'unassigned', label: 'Unassigned', icon: Zap },
  { key: 'email', label: 'Email', icon: Mail },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'kb', label: 'Knowledge Base', icon: BookOpen },
  { key: 'saved_replies', label: 'Saved Replies', icon: MessageSquareText },
  { key: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { key: 'automation', label: 'Automation', icon: Workflow },
  { key: 'settings', label: 'Settings', icon: Settings }
];

export const AdminSupportDesk: React.FC = () => {
  const [activeNav, setActiveNav] = useState<NavKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickStatus, setQuickStatus] = useState<string | undefined>(undefined);
  const [customerEmail, setCustomerEmail] = useState<string | null>(null);

  const [dbConfigured, setDbConfigured] = useState<boolean>(true);
  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [admins, setAdmins] = useState<SupportAdminMember[]>([]);
  const [savedReplies, setSavedReplies] = useState<SupportSavedReply[]>([]);
  const [notifications, setNotifications] = useState<SupportNotification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [banner, setBanner] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  const notify = (text: string, type: 'success' | 'error' | 'info' = 'info') => {
    setBanner({ text, type });
    window.setTimeout(() => {
      setBanner((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  };

  const loadBootstrap = async () => {
    try {
      const status = await supportApi.getStatus();
      setDbConfigured(status.dbConfigured);
      const cats = await supportApi.getCategories();
      setCategories(cats);
      if (status.dbConfigured) {
        const [bundle, replies, notifs] = await Promise.all([
          supportApi.getSettingsBundle().catch(() => null),
          supportApi.listSavedReplies().catch(() => []),
          supportApi.listAdminNotifications().catch(() => [])
        ]);
        if (bundle) {
          setCategories(bundle.categories);
          setAdmins(bundle.admins);
        }
        setSavedReplies(replies);
        setNotifications(notifs);
      }
    } catch {
      // Errors surfaced honestly in individual views
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;

  const renderContent = () => {
    switch (activeNav) {
      case 'overview':
        return (
          <SupportOverviewView
            mode="overview"
            onQuickFilter={(view, status) => {
              setQuickStatus(status);
              setActiveNav(view);
            }}
            onError={(m) => notify(m, 'error')}
          />
        );
      case 'reports':
        return (
          <SupportOverviewView
            mode="reports"
            onQuickFilter={(view, status) => {
              setQuickStatus(status);
              setActiveNav(view);
            }}
            onError={(m) => notify(m, 'error')}
          />
        );
      case 'inbox':
      case 'my':
      case 'all':
      case 'unassigned':
        return (
          <SupportTicketWorkspace
            view={activeNav}
            initialStatus={quickStatus}
            categories={categories}
            admins={admins}
            savedReplies={savedReplies}
            onNotify={notify}
            onOpenCustomer={(email) => {
              setCustomerEmail(email);
              setActiveNav('customers');
            }}
          />
        );
      case 'email':
        return <SupportEmailView onNotify={notify} />;
      case 'customers':
        return <SupportCustomersView initialEmail={customerEmail} onNotify={notify} />;
      case 'kb':
        return <SupportKbAdminView onNotify={notify} />;
      case 'saved_replies':
        return (
          <SupportSavedRepliesView
            replies={savedReplies}
            onRefresh={() => supportApi.listSavedReplies().then(setSavedReplies).catch(() => {})}
            onNotify={notify}
          />
        );
      case 'automation':
        return <SupportAutomationView onNotify={notify} />;
      case 'settings':
        return <SupportSettingsView onNotify={notify} onUpdated={loadBootstrap} />;
    }
  };

  return (
    <div className="min-h-[720px] rounded-2xl border border-white/[0.08] bg-[#090C12] text-slate-100 overflow-hidden flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <div className="lg:hidden px-4 py-3 border-b border-white/[0.08] flex items-center justify-between bg-[#0C1016]">
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="flex items-center gap-2 text-sm font-semibold text-white cursor-pointer"
          aria-label="Toggle Support Desk menu"
        >
          {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          <span>Support Desk</span>
        </button>
        <span className="text-[11px] text-slate-400">{NAV_ITEMS.find((i) => i.key === activeNav)?.label}</span>
      </div>

      {/* Left Sidebar (12 views) */}
      <nav
        aria-label="Support Desk Navigation"
        className={`${
          mobileMenuOpen ? 'block' : 'hidden'
        } lg:block w-full lg:w-56 shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#0C1016] p-3 space-y-4`}
      >
        <div className="px-2.5 pt-1 flex items-center justify-between">
          <div>
            <h1 className="text-sm font-semibold text-white tracking-tight">Support Desk</h1>
            <p className="text-[10px] font-mono text-slate-500 truncate max-w-[140px]">ultragltichsupport@gmail.com</p>
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer relative"
              aria-label="Support notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="text-[9px] font-bold bg-rose-500 text-white rounded-full px-1 absolute -top-0.5 -right-0.5 tabular-nums">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 lg:left-0 mt-2 w-72 rounded-xl border border-white/[0.1] bg-[#0F131A] shadow-2xl z-40 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Notifications</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await supportApi.markAllAdminNotificationsRead().catch(() => {});
                      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                    }}
                    className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.05]">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500 text-center">No notifications yet.</p>
                  ) : (
                    notifications.slice(0, 15).map((n) => (
                      <div key={n.id} className={`px-3.5 py-2.5 text-xs space-y-0.5 ${n.isRead ? 'opacity-60' : ''}`}>
                        <p className="text-slate-200 font-medium">{n.title}</p>
                        <p className="text-[11px] text-slate-400 line-clamp-2">{n.body}</p>
                        <p className="text-[10px] text-slate-500 font-mono">{formatRelativeTime(n.createdAt)}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav(item.key);
                    setQuickStatus(undefined);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-white/[0.1] text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 space-y-4 overflow-x-hidden">
        {!dbConfigured && (
          <div className="px-4 py-3 rounded-lg border border-amber-500/30 bg-amber-950/20 text-xs text-amber-200">
            Server database key (<code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>) is not configured in this environment. Apply{' '}
            <code className="font-mono">supabase/migrations/2026_ultra_support_desk_overhaul.sql</code> and set the service-role secret to enable live persistence.
          </div>
        )}

        {banner && (
          <div
            role="status"
            className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              banner.type === 'error'
                ? 'border-rose-500/30 bg-rose-950/25 text-rose-200'
                : banner.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-950/25 text-emerald-200'
                  : 'border-white/[0.12] bg-[#141923] text-slate-200'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="text-current opacity-70 hover:opacity-100 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {renderContent()}
      </main>
    </div>
  );
};
