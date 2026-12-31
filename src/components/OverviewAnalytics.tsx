import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ComposedChart,
  Line,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Factory,
  Gauge,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { getAccessibleLines } from '@/services/dataService';
import { formatNumber, formatPercent, round2, round3 } from '@/lib/calculations';
import { KpiCard, StatusBadge } from './ui';

export const OverviewAnalytics: React.FC<{
  onOpenLine?: (lineId: string) => void;
  onOpenApprovals?: () => void;
  compact?: boolean;
}> = ({ onOpenLine, onOpenApprovals }) => {
  const { db, currentUser, selectedDate, selectedShiftId } = useApp();

  const lines = useMemo(
    () => (currentUser ? getAccessibleLines(currentUser, db) : []),
    [currentUser, db],
  );
  const lineIds = useMemo(() => new Set(lines.map((l) => l.id)), [lines]);

  const metrics = useMemo(() => {
    const targets = db.hourlyTargets.filter(
      (ht) => ht.productionDate === selectedDate && ht.shiftId === selectedShiftId && lineIds.has(ht.lineId),
    );
    const prods = db.hourlyProduction.filter(
      (hp) => hp.productionDate === selectedDate && hp.shiftId === selectedShiftId && lineIds.has(hp.lineId),
    );

    const totalDailyTarget = round3(targets.reduce((s, t) => s + t.targetQty, 0));
    const approvedActual = round3(
      prods.filter((p) => p.status === 'APPROVED').reduce((s, p) => s + p.actualQty, 0),
    );
    const pendingActual = round3(
      prods
        .filter((p) => p.status === 'PENDING_APPROVAL' || p.status === 'RESUBMITTED')
        .reduce((s, p) => s + p.actualQty, 0),
    );
    const officialAchievement = totalDailyTarget > 0 ? round2((approvedActual / totalDailyTarget) * 100) : 0;

    const approvedCount = prods.filter((p) => p.status === 'APPROVED').length;
    const pendingCount = prods.filter((p) => p.status === 'PENDING_APPROVAL' || p.status === 'RESUBMITTED').length;
    const rejectedCount = prods.filter((p) => p.status === 'REJECTED').length;
    const notSubmittedCount = Math.max(0, targets.length - prods.length);
    const totalShortageApproved = round3(
      prods.filter((p) => p.status === 'APPROVED').reduce((s, p) => s + p.shortageQty, 0),
    );

    // Line-wise chart & table data
    const lineSummary = lines.map((line) => {
      const lt = targets.filter((t) => t.lineId === line.id);
      const lp = prods.filter((p) => p.lineId === line.id);
      const target = round3(lt.reduce((s, t) => s + t.targetQty, 0));
      const approved = round3(lp.filter((p) => p.status === 'APPROVED').reduce((s, p) => s + p.actualQty, 0));
      const pending = round3(
        lp
          .filter((p) => p.status === 'PENDING_APPROVAL' || p.status === 'RESUBMITTED')
          .reduce((s, p) => s + p.actualQty, 0),
      );
      const shortage = round3(lp.filter((p) => p.status === 'APPROVED').reduce((s, p) => s + p.shortageQty, 0));
      const achievement = target > 0 ? round2((approved / target) * 100) : 0;
      const pendingCnt = lp.filter((p) => p.status === 'PENDING_APPROVAL' || p.status === 'RESUBMITTED').length;
      const rejectedCnt = lp.filter((p) => p.status === 'REJECTED').length;
      const superior = db.users.find((u) => u.roleCode === 'SUPERIOR' && u.assignedLineIds.includes(line.id));

      return {
        lineId: line.id,
        lineName: line.name,
        lineCode: line.lineCode,
        department: line.department,
        superiorName: superior?.fullName || 'Unassigned',
        target,
        approved,
        pending,
        shortage,
        remaining: round3(Math.max(0, target - approved)),
        achievement,
        submittedCount: lp.length,
        totalSlots: lt.length,
        pendingCnt,
        rejectedCnt,
      };
    });

    // Hourly progression across visible lines
    const shift = db.shifts.find((s) => s.id === selectedShiftId);
    const hourlyChart = (shift?.hourSlots || []).map((slot) => {
      const slotTargets = targets.filter((t) => t.hourNo === slot.hourNo);
      const slotProds = prods.filter((p) => p.hourNo === slot.hourNo);
      return {
        hour: slot.label,
        target: round3(slotTargets.reduce((s, t) => s + t.targetQty, 0)),
        approved: round3(slotProds.filter((p) => p.status === 'APPROVED').reduce((s, p) => s + p.actualQty, 0)),
        pending: round3(
          slotProds
            .filter((p) => p.status === 'PENDING_APPROVAL' || p.status === 'RESUBMITTED')
            .reduce((s, p) => s + p.actualQty, 0),
        ),
      };
    });

    // Shortage breakdown (reason Pareto) across selected date + last 7 days for rich insight
    const reasonTotals = new Map<string, number>();
    prods
      .filter((p) => p.shortageQty > 0 && p.shortageReasonId)
      .forEach((p) => {
        const rName = db.shortageReasons.find((r) => r.id === p.shortageReasonId)?.name || 'Other';
        reasonTotals.set(rName, round3((reasonTotals.get(rName) || 0) + p.shortageQty));
      });
    const shortageChart = Array.from(reasonTotals.entries())
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty);

    const statusPie = [
      { name: 'Approved', value: approvedCount, color: '#10b981' },
      { name: 'Pending / Resubmitted', value: pendingCount, color: '#f59e0b' },
      { name: 'Rejected', value: rejectedCount, color: '#ef4444' },
      { name: 'Not Submitted', value: notSubmittedCount, color: '#94a3b8' },
    ].filter((s) => s.value > 0);

    return {
      totalDailyTarget,
      approvedActual,
      pendingActual,
      officialAchievement,
      approvedCount,
      pendingCount,
      rejectedCount,
      notSubmittedCount,
      totalShortageApproved,
      lineSummary,
      hourlyChart,
      shortageChart,
      statusPie,
    };
  }, [db, lines, lineIds, selectedDate, selectedShiftId]);

  if (!currentUser) return null;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Active Lines"
          value={lines.filter((l) => l.isActive).length}
          subtext={`${lines.length} total assigned lines`}
          icon={<Factory className="h-5 w-5" />}
          accent="navy"
        />
        <KpiCard
          label="Daily Target"
          value={formatNumber(metrics.totalDailyTarget)}
          subtext="Combined shift target units"
          icon={<Target className="h-5 w-5" />}
          accent="navy"
        />
        <KpiCard
          label="Official Approved Actual"
          value={formatNumber(metrics.approvedActual)}
          subtext={`+${formatNumber(metrics.pendingActual)} pending (excluded from official total)`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="green"
        />
        <KpiCard
          label="Achievement %"
          value={formatPercent(metrics.officialAchievement)}
          subtext={`Approved shortage: ${formatNumber(metrics.totalShortageApproved)} units`}
          icon={<Gauge className="h-5 w-5" />}
          accent={metrics.officialAchievement >= 90 ? 'green' : metrics.officialAchievement >= 60 ? 'amber' : 'red'}
        />
      </div>

      {/* Workflow Status Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Approved</p>
            <p className="text-xl font-bold text-navy-900 tabular-nums mt-0.5">{metrics.approvedCount}</p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
        </div>
        <button
          type="button"
          onClick={onOpenApprovals}
          className="card px-4 py-3 flex items-center justify-between text-left hover:border-amber-400 transition-colors"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">Pending Approval</p>
            <p className="text-xl font-bold text-navy-900 tabular-nums mt-0.5">{metrics.pendingCount}</p>
          </div>
          <Clock className="h-5 w-5 text-amber-500" />
        </button>
        <div className="card px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">Rejected</p>
            <p className="text-xl font-bold text-navy-900 tabular-nums mt-0.5">{metrics.rejectedCount}</p>
          </div>
          <XCircle className="h-5 w-5 text-rose-500" />
        </div>
        <div className="card px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Not Submitted</p>
            <p className="text-xl font-bold text-navy-900 tabular-nums mt-0.5">{metrics.notSubmittedCount}</p>
          </div>
          <AlertTriangle className="h-5 w-5 text-slate-400" />
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="card p-5 xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900">Line-wise Target vs Official Approved Output</h3>
              <p className="text-xs text-slate-500">Pending submissions are shown separately and excluded from official totals</p>
            </div>
            <TrendingUp className="h-4 w-4 text-navy-700" />
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.lineSummary} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="lineName" tick={{ fill: '#334155', fontSize: 12 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    borderColor: '#cbd5e1',
                    boxShadow: '0 10px 25px rgba(11,31,58,0.1)',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="target" name="Daily Target" fill="#102A43" radius={[5, 5, 0, 0]} />
                <Bar dataKey="approved" name="Approved Actual" fill="#10b981" radius={[5, 5, 0, 0]} />
                <Bar dataKey="pending" name="Pending (Unofficial)" fill="#f59e0b" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-navy-900">Submission Status Split</h3>
          <p className="text-xs text-slate-500 mb-4">Across all scheduled hourly slots</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={metrics.statusPie}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={2}
                >
                  {metrics.statusPie.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            {metrics.statusPie.map((s) => (
              <div key={s.name} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                <span className="flex items-center gap-1.5 truncate text-slate-600">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  <span className="truncate">{s.name.split(' ')[0]}</span>
                </span>
                <span className="font-bold text-navy-900 tabular-nums">{s.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Second Charts Row: Hourly Progression + Shortage Causes */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="text-sm font-bold text-navy-900">Hourly Production Progression</h3>
          <p className="text-xs text-slate-500 mb-4">Shift hourly target compared to approved &amp; pending output</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={metrics.hourlyChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="hour" tick={{ fill: '#334155', fontSize: 12 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 12 }} />
                <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="approved" name="Approved" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                <Bar dataKey="pending" name="Pending" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Line type="monotone" dataKey="target" name="Target" stroke="#0B1F3A" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-navy-900">Shortage Root-Cause Analysis (Selected Shift)</h3>
          <p className="text-xs text-slate-500 mb-4">Total units lost grouped by mandatory shortage reason</p>
          {metrics.shortageChart.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-400">
              No shortages recorded for this date and shift.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={metrics.shortageChart}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#64748b', fontSize: 12 }} />
                  <YAxis type="category" dataKey="name" width={125} tick={{ fill: '#334155', fontSize: 11 }} />
                  <Tooltip contentStyle={{ borderRadius: '10px', fontSize: '12px' }} />
                  <Bar dataKey="qty" name="Units Short" fill="#ef4444" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Line-wise Summary Table */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-navy-900">Line-wise Production Snapshot</h3>
            <p className="text-xs text-slate-500">Click any line to inspect hourly breakdown</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Production Line</th>
                <th className="table-th">Assigned Superior</th>
                <th className="table-th text-right">Target</th>
                <th className="table-th text-right">Approved</th>
                <th className="table-th text-right">Pending</th>
                <th className="table-th text-right">Shortage</th>
                <th className="table-th text-right">Achievement</th>
                <th className="table-th">Hours Logged</th>
                <th className="table-th">Status</th>
              </tr>
            </thead>
            <tbody>
              {metrics.lineSummary.map((row) => (
                <tr
                  key={row.lineId}
                  onClick={() => onOpenLine?.(row.lineId)}
                  className={onOpenLine ? 'hover:bg-navy-50/50 cursor-pointer transition-colors' : ''}
                >
                  <td className="table-td">
                    <p className="font-semibold text-navy-900">{row.lineName}</p>
                    <p className="text-[11px] text-slate-400">{row.department}</p>
                  </td>
                  <td className="table-td text-slate-600">{row.superiorName}</td>
                  <td className="table-td text-right font-semibold tabular-nums">{formatNumber(row.target)}</td>
                  <td className="table-td text-right font-semibold text-emerald-700 tabular-nums">
                    {formatNumber(row.approved)}
                  </td>
                  <td className="table-td text-right font-medium text-amber-700 tabular-nums">
                    {formatNumber(row.pending)}
                  </td>
                  <td className="table-td text-right font-medium text-rose-600 tabular-nums">
                    {formatNumber(row.shortage)}
                  </td>
                  <td className="table-td text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="hidden sm:block w-16 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-navy-800"
                          style={{ width: `${Math.min(100, row.achievement)}%` }}
                        />
                      </div>
                      <span className="font-bold text-navy-900 tabular-nums">{formatPercent(row.achievement)}</span>
                    </div>
                  </td>
                  <td className="table-td tabular-nums text-slate-600">
                    {row.submittedCount} / {row.totalSlots}
                  </td>
                  <td className="table-td">
                    {row.rejectedCnt > 0 ? (
                      <StatusBadge status="REJECTED" />
                    ) : row.pendingCnt > 0 ? (
                      <StatusBadge status="PENDING_APPROVAL" />
                    ) : row.submittedCount > 0 ? (
                      <StatusBadge status="APPROVED" locked />
                    ) : (
                      <StatusBadge status="NOT_SUBMITTED" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
