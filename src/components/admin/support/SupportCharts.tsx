// Lightweight, zero-dependency accessible SVG charts and formatting helpers for Support Desk.

import React from 'react';
import {
  SUPPORT_PRIORITY_LABELS,
  SUPPORT_STATUS_LABELS,
  type SupportTicketPriority,
  type SupportTicketStatus
} from '../../../types/support';

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.round((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604_800) return `${Math.floor(diffSec / 86_400)}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getStatusDotColor(status: SupportTicketStatus): string {
  switch (status) {
    case 'new':
      return 'text-sky-400';
    case 'open':
      return 'text-emerald-400';
    case 'in_progress':
      return 'text-indigo-400';
    case 'waiting_customer':
      return 'text-amber-400';
    case 'waiting_internal':
      return 'text-slate-400';
    case 'escalated':
      return 'text-rose-400';
    case 'resolved':
      return 'text-teal-400';
    case 'closed':
      return 'text-zinc-500';
  }
}

export function getPriorityTextColor(priority: SupportTicketPriority): string {
  switch (priority) {
    case 'critical':
      return 'text-rose-400';
    case 'urgent':
      return 'text-orange-400';
    case 'high':
      return 'text-amber-300';
    case 'normal':
      return 'text-slate-300';
    case 'low':
      return 'text-slate-500';
  }
}

export function statusLabel(status: string): string {
  return (SUPPORT_STATUS_LABELS as Record<string, string>)[status] || status;
}

export function priorityLabel(priority: string): string {
  return (SUPPORT_PRIORITY_LABELS as Record<string, string>)[priority] || priority;
}

export const VolumeBarChart: React.FC<{
  data: Array<{ date: string; created: number; resolved: number }>;
}> = ({ data }) => {
  const maxVal = Math.max(1, ...data.map((d) => Math.max(d.created, d.resolved)));
  const visible = data.slice(-30);
  const hasAnyData = visible.some((d) => d.created > 0 || d.resolved > 0);

  if (!hasAnyData) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-500 border-t border-white/[0.06]">
        No ticket volume recorded in this date range.
      </div>
    );
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center gap-5 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[2px] bg-sky-400/90 inline-block" /> Created
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-400/80 inline-block" /> Resolved
        </span>
      </div>
      <div
        className="h-44 flex items-end gap-1 pt-2 border-t border-white/[0.06]"
        role="img"
        aria-label="Daily created and resolved support ticket volume chart"
      >
        {visible.map((point) => {
          const cPct = (point.created / maxVal) * 100;
          const rPct = (point.resolved / maxVal) * 100;
          return (
            <div
              key={point.date}
              className="flex-1 flex flex-col items-center justify-end h-full group relative"
              title={`${point.date}: ${point.created} created, ${point.resolved} resolved`}
            >
              <div className="w-full flex items-end justify-center gap-[1px] h-full">
                <div
                  className="flex-1 max-w-[10px] bg-sky-400/85 rounded-t-[2px] transition-opacity group-hover:opacity-100 opacity-90"
                  style={{ height: `${Math.max(point.created > 0 ? 4 : 0, cPct)}%` }}
                />
                <div
                  className="flex-1 max-w-[10px] bg-emerald-400/75 rounded-t-[2px] transition-opacity group-hover:opacity-100 opacity-85"
                  style={{ height: `${Math.max(point.resolved > 0 ? 4 : 0, rPct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono tabular-nums">
        <span>{visible[0]?.date || ''}</span>
        <span>Peak: {maxVal} / day</span>
        <span>{visible[visible.length - 1]?.date || ''}</span>
      </div>
    </div>
  );
};

export const BreakdownBarList: React.FC<{
  items: Array<{ label: string; count: number; colorClass?: string }>;
  emptyText?: string;
}> = ({ items, emptyText = 'No records yet.' }) => {
  const max = Math.max(1, ...items.map((i) => i.count));
  const total = items.reduce((sum, i) => sum + i.count, 0);

  if (items.length === 0 || total === 0) {
    return <p className="text-xs text-slate-500 py-4">{emptyText}</p>;
  }

  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.label} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 truncate pr-2">{item.label}</span>
            <span className="text-slate-400 font-mono tabular-nums shrink-0">
              {item.count} <span className="text-slate-600">({Math.round((item.count / total) * 100)}%)</span>
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full ${item.colorClass || 'bg-slate-300/80'}`}
              style={{ width: `${Math.max(item.count > 0 ? 2 : 0, (item.count / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
};
