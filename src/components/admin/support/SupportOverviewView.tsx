// Support Desk Overview & Reports/Analytics Views — 100% real database-backed metrics.

import React, { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { supportApi } from '../../../services/supportService';
import type { SupportAnalyticsSummary } from '../../../types/support';
import { BreakdownBarList, VolumeBarChart, priorityLabel, statusLabel } from './SupportCharts';

interface Props {
  mode: 'overview' | 'reports';
  onQuickFilter: (view: 'inbox' | 'unassigned' | 'all', status?: string) => void;
  onError: (msg: string) => void;
}

export const SupportOverviewView: React.FC<Props> = ({ mode, onQuickFilter, onError }) => {
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [data, setData] = useState<SupportAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const load = async (days: number) => {
    setLoading(true);
    try {
      const res = await supportApi.getAnalytics(days);
      setData(res);
    } catch (err: any) {
      onError(err?.message || 'Could not load Support Desk metrics.');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(rangeDays);
  }, [rangeDays]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await supportApi.downloadCsvReport(rangeDays);
    } catch (err: any) {
      onError(err?.message || 'Failed to export CSV report.');
    } finally {
      setExporting(false);
    }
  };

  const kpis = data
    ? [
        { label: 'Total Tickets', value: String(data.totals.totalTickets), action: () => onQuickFilter('all') },
        { label: 'Open Queue', value: String(data.totals.openTickets), action: () => onQuickFilter('inbox', 'active') },
        { label: 'Unassigned', value: String(data.totals.unassignedTickets), action: () => onQuickFilter('unassigned') },
        { label: 'Overdue SLA', value: String(data.totals.overdueSlaTickets), highlight: data.totals.overdueSlaTickets > 0, action: () => onQuickFilter('all', 'escalated') },
        {
          label: 'Avg First Response',
          value: data.performance.avgFirstResponseMinutes !== null ? `${data.performance.avgFirstResponseMinutes}m` : '—'
        },
        {
          label: 'Avg Resolution',
          value: data.performance.avgResolutionHours !== null ? `${data.performance.avgResolutionHours}h` : '—'
        },
        {
          label: 'CSAT Average',
          value: data.performance.csatAverage !== null ? `${data.performance.csatAverage}/5 (${data.performance.csatResponseCount})` : '—'
        },
        {
          label: 'Reopen Rate',
          value: data.performance.reopenRatePct !== null ? `${data.performance.reopenRatePct}%` : '—'
        }
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white tracking-tight">
            {mode === 'overview' ? 'Support Overview' : 'Reports & Analytics'}
          </h2>
          <p className="text-xs text-slate-400">
            Live metrics calculated directly from persisted Support Desk records.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center border border-white/[0.08] rounded-lg overflow-hidden bg-[#0F131A]">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRangeDays(d)}
                className={`px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  rangeDays === d ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => load(rangeDays)}
            className="p-2 rounded-lg border border-white/[0.08] bg-[#0F131A] text-slate-300 hover:text-white cursor-pointer"
            aria-label="Refresh analytics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || !data}
            className="px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#0F131A] text-xs font-medium text-slate-200 hover:bg-white/[0.06] cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl border border-white/[0.06] bg-[#0F131A] animate-pulse" />
          ))}
        </div>
      ) : !data ? (
        <div className="p-8 rounded-xl border border-white/[0.08] bg-[#0F131A] text-center text-sm text-slate-400">
          Metrics are unavailable until the Support Desk database migration is applied and SUPABASE_SERVICE_ROLE_KEY is configured.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-white/[0.06] border border-white/[0.08] rounded-xl overflow-hidden">
            {kpis.map((kpi) => (
              <button
                key={kpi.label}
                type="button"
                disabled={!kpi.action}
                onClick={kpi.action}
                className={`p-4 bg-[#0F131A] text-left transition-colors ${
                  kpi.action ? 'hover:bg-[#141923] cursor-pointer' : 'cursor-default'
                }`}
              >
                <p className="text-[11px] font-medium text-slate-400">{kpi.label}</p>
                <p
                  className={`text-xl font-semibold tabular-nums tracking-tight mt-1 ${
                    kpi.highlight ? 'text-rose-400' : 'text-white'
                  }`}
                >
                  {kpi.value}
                </p>
              </button>
            ))}
          </div>

          <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Ticket Volume Trend</h3>
              <span className="text-[11px] text-slate-500 font-mono">Last {Math.min(rangeDays, 30)} days</span>
            </div>
            <VolumeBarChart data={data.dailyVolume} />
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
              <h3 className="text-sm font-semibold text-white">By Status</h3>
              <BreakdownBarList
                items={data.byStatus.map((s) => ({
                  label: statusLabel(s.status),
                  count: s.count,
                  colorClass: s.status === 'escalated' ? 'bg-rose-400/80' : s.status === 'resolved' ? 'bg-emerald-400/80' : 'bg-sky-400/80'
                }))}
              />
            </section>

            <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
              <h3 className="text-sm font-semibold text-white">By Priority</h3>
              <BreakdownBarList
                items={data.byPriority.map((p) => ({
                  label: priorityLabel(p.priority),
                  count: p.count,
                  colorClass: p.priority === 'critical' ? 'bg-rose-400' : p.priority === 'urgent' ? 'bg-orange-400' : 'bg-slate-300/80'
                }))}
              />
            </section>

            <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
              <h3 className="text-sm font-semibold text-white">By Category ({rangeDays}d)</h3>
              <BreakdownBarList items={data.byCategory.slice(0, 8).map((c) => ({ label: c.name, count: c.count }))} />
            </section>
          </div>

          {mode === 'reports' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
                <h3 className="text-sm font-semibold text-white">By Intake Source ({rangeDays}d)</h3>
                <BreakdownBarList items={data.bySource.map((s) => ({ label: s.source.replace(/_/g, ' '), count: s.count }))} />
              </section>

              <section className="p-5 rounded-xl border border-white/[0.08] bg-[#0F131A] space-y-3">
                <h3 className="text-sm font-semibold text-white">Team Workload ({rangeDays}d)</h3>
                {data.topAgents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No assigned tickets in this range.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-white/[0.06]">
                          <th className="py-2 font-medium">Agent</th>
                          <th className="py-2 font-medium text-right">Assigned</th>
                          <th className="py-2 font-medium text-right">Resolved</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {data.topAgents.map((a) => (
                          <tr key={a.email}>
                            <td className="py-2 text-slate-200">{a.name} · <span className="text-slate-500">{a.email}</span></td>
                            <td className="py-2 text-right font-mono tabular-nums text-slate-300">{a.assigned}</td>
                            <td className="py-2 text-right font-mono tabular-nums text-emerald-400">{a.resolved}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
};
