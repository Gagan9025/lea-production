import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { getAccessibleLines } from '@/services/dataService';
import { exportToExcel, exportToPDF, type ExportColumn } from '@/services/exportService';
import {
  addDaysISO,
  formatNumber,
  formatPercent,
  formatShortDate,
  getTodayISO,
  round2,
  round3,
} from '@/lib/calculations';
import { SectionHeader } from './ui';

type ReportType =
  | 'HOURLY'
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'LINE_WISE'
  | 'SHORTAGE'
  | 'USER_PERFORMANCE'
  | 'APPROVAL_HISTORY';

const REPORT_OPTIONS: Array<{ id: ReportType; label: string }> = [
  { id: 'HOURLY', label: 'Hourly Production' },
  { id: 'DAILY', label: 'Daily Summary' },
  { id: 'WEEKLY', label: 'Weekly Production' },
  { id: 'MONTHLY', label: 'Monthly Production' },
  { id: 'LINE_WISE', label: 'Line-wise Achievement' },
  { id: 'SHORTAGE', label: 'Shortage Analysis' },
  { id: 'USER_PERFORMANCE', label: 'Line Superior Performance' },
  { id: 'APPROVAL_HISTORY', label: 'Approval History' },
];

export const ReportsView: React.FC = () => {
  const { db, currentUser, pushToast, triggerLoader } = useApp();
  const [reportType, setReportType] = useState<ReportType>('DAILY');
  const [fromDate, setFromDate] = useState(() => addDaysISO(getTodayISO(), -6));
  const [toDate, setToDate] = useState(() => getTodayISO());
  const [lineFilter, setLineFilter] = useState('ALL');
  const [officialOnly, setOfficialOnly] = useState(true);

  const lines = useMemo(
    () => (currentUser ? getAccessibleLines(currentUser, db) : []),
    [currentUser, db],
  );
  const lineIds = useMemo(() => new Set(lines.map((l) => l.id)), [lines]);

  const builtReport = useMemo(() => {
    const filteredTargets = db.hourlyTargets.filter(
      (t) =>
        t.productionDate >= fromDate &&
        t.productionDate <= toDate &&
        lineIds.has(t.lineId) &&
        (lineFilter === 'ALL' || t.lineId === lineFilter),
    );
    const filteredProds = db.hourlyProduction.filter(
      (p) =>
        p.productionDate >= fromDate &&
        p.productionDate <= toDate &&
        lineIds.has(p.lineId) &&
        (lineFilter === 'ALL' || p.lineId === lineFilter) &&
        (!officialOnly || p.status === 'APPROVED'),
    );

    const totalTarget = round3(filteredTargets.reduce((s, t) => s + t.targetQty, 0));
    const totalActual = round3(filteredProds.reduce((s, p) => s + p.actualQty, 0));
    const totalShortage = round3(filteredProds.reduce((s, p) => s + p.shortageQty, 0));
    const totalAch = totalTarget > 0 ? round2((totalActual / totalTarget) * 100) : 0;

    const summaryPairs = [
      { label: 'Total Target', value: formatNumber(totalTarget) },
      { label: officialOnly ? 'Approved Actual' : 'Submitted Actual', value: formatNumber(totalActual) },
      { label: 'Total Shortage', value: formatNumber(totalShortage) },
      { label: 'Achievement %', value: formatPercent(totalAch) },
    ];

    let columns: ExportColumn[] = [];
    let rows: Record<string, string | number>[] = [];

    if (reportType === 'HOURLY') {
      columns = [
        { header: 'Date', key: 'date' },
        { header: 'Line', key: 'line' },
        { header: 'Hour', key: 'hour' },
        { header: 'Target', key: 'target' },
        { header: 'Actual', key: 'actual' },
        { header: 'Shortage', key: 'shortage' },
        { header: 'Excess', key: 'excess' },
        { header: 'Ach %', key: 'ach' },
        { header: 'Reason', key: 'reason' },
        { header: 'Status', key: 'status' },
      ];
      rows = filteredProds
        .sort((a, b) => (a.productionDate + a.lineId + a.hourNo).localeCompare(b.productionDate + b.lineId + b.hourNo))
        .map((p) => ({
          date: p.productionDate,
          line: db.productionLines.find((l) => l.id === p.lineId)?.name || '',
          hour: p.hourLabel,
          target: p.targetQty,
          actual: p.actualQty,
          shortage: p.shortageQty,
          excess: p.excessQty,
          ach: `${p.achievementPct}%`,
          reason: db.shortageReasons.find((r) => r.id === p.shortageReasonId)?.name || '—',
          status: p.status,
        }));
    } else if (reportType === 'DAILY' || reportType === 'WEEKLY' || reportType === 'MONTHLY') {
      const grouped = new Map<string, { target: number; actual: number; shortage: number; excess: number }>();
      const getBucket = (dateStr: string) => {
        if (reportType === 'DAILY') return dateStr;
        if (reportType === 'MONTHLY') return dateStr.slice(0, 7);
        const [y, m, d] = dateStr.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        const weekStart = addDaysISO(dateStr, -dt.getUTCDay());
        return `Week of ${weekStart}`;
      };
      filteredTargets.forEach((t) => {
        const key = getBucket(t.productionDate);
        const cur = grouped.get(key) || { target: 0, actual: 0, shortage: 0, excess: 0 };
        cur.target = round3(cur.target + t.targetQty);
        grouped.set(key, cur);
      });
      filteredProds.forEach((p) => {
        const key = getBucket(p.productionDate);
        const cur = grouped.get(key) || { target: 0, actual: 0, shortage: 0, excess: 0 };
        cur.actual = round3(cur.actual + p.actualQty);
        cur.shortage = round3(cur.shortage + p.shortageQty);
        cur.excess = round3(cur.excess + p.excessQty);
        grouped.set(key, cur);
      });
      columns = [
        { header: 'Period', key: 'period', width: 20 },
        { header: 'Target', key: 'target' },
        { header: 'Actual', key: 'actual' },
        { header: 'Shortage', key: 'shortage' },
        { header: 'Excess', key: 'excess' },
        { header: 'Remaining', key: 'remaining' },
        { header: 'Achievement %', key: 'ach' },
      ];
      rows = Array.from(grouped.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([period, v]) => ({
          period,
          target: v.target,
          actual: v.actual,
          shortage: v.shortage,
          excess: v.excess,
          remaining: round3(Math.max(0, v.target - v.actual)),
          ach: `${v.target > 0 ? round2((v.actual / v.target) * 100) : 0}%`,
        }));
    } else if (reportType === 'LINE_WISE') {
      columns = [
        { header: 'Line Code', key: 'code' },
        { header: 'Production Line', key: 'line' },
        { header: 'Department', key: 'dept' },
        { header: 'Target', key: 'target' },
        { header: 'Actual', key: 'actual' },
        { header: 'Shortage', key: 'shortage' },
        { header: 'Achievement %', key: 'ach' },
      ];
      rows = lines
        .filter((l) => lineFilter === 'ALL' || l.id === lineFilter)
        .map((line) => {
          const tgt = round3(filteredTargets.filter((t) => t.lineId === line.id).reduce((s, t) => s + t.targetQty, 0));
          const act = round3(filteredProds.filter((p) => p.lineId === line.id).reduce((s, p) => s + p.actualQty, 0));
          const sho = round3(filteredProds.filter((p) => p.lineId === line.id).reduce((s, p) => s + p.shortageQty, 0));
          return {
            code: line.lineCode,
            line: line.name,
            dept: line.department,
            target: tgt,
            actual: act,
            shortage: sho,
            ach: `${tgt > 0 ? round2((act / tgt) * 100) : 0}%`,
          };
        });
    } else if (reportType === 'SHORTAGE') {
      const byReason = new Map<string, { occurrences: number; units: number }>();
      filteredProds
        .filter((p) => p.shortageQty > 0)
        .forEach((p) => {
          const name = db.shortageReasons.find((r) => r.id === p.shortageReasonId)?.name || 'Other';
          const cur = byReason.get(name) || { occurrences: 0, units: 0 };
          cur.occurrences += 1;
          cur.units = round3(cur.units + p.shortageQty);
          byReason.set(name, cur);
        });
      columns = [
        { header: 'Shortage Reason', key: 'reason', width: 26 },
        { header: 'Incidents', key: 'incidents' },
        { header: 'Units Lost', key: 'units' },
        { header: 'Share %', key: 'share' },
      ];
      rows = Array.from(byReason.entries())
        .sort((a, b) => b[1].units - a[1].units)
        .map(([reason, v]) => ({
          reason,
          incidents: v.occurrences,
          units: v.units,
          share: `${totalShortage > 0 ? round2((v.units / totalShortage) * 100) : 0}%`,
        }));
    } else if (reportType === 'USER_PERFORMANCE') {
      const superiors = db.users.filter((u) => u.roleCode === 'SUPERIOR');
      columns = [
        { header: 'User ID', key: 'code' },
        { header: 'Line Superior', key: 'name', width: 24 },
        { header: 'Submissions', key: 'subs' },
        { header: 'Approved', key: 'approved' },
        { header: 'Rejected', key: 'rejected' },
        { header: 'Approval Rate', key: 'rate' },
        { header: 'Avg Achievement', key: 'ach' },
      ];
      rows = superiors.map((u) => {
        const up = db.hourlyProduction.filter(
          (p) =>
            p.lineSuperiorId === u.id &&
            p.productionDate >= fromDate &&
            p.productionDate <= toDate &&
            lineIds.has(p.lineId),
        );
        const app = up.filter((p) => p.status === 'APPROVED').length;
        const rej = up.filter((p) => p.status === 'REJECTED').length;
        const avgAch = up.length ? round2(up.reduce((s, p) => s + p.achievementPct, 0) / up.length) : 0;
        return {
          code: u.userCode,
          name: u.fullName,
          subs: up.length,
          approved: app,
          rejected: rej,
          rate: `${up.length ? round2((app / up.length) * 100) : 0}%`,
          ach: `${avgAch}%`,
        };
      });
    } else {
      columns = [
        { header: 'Submission ID', key: 'subId', width: 26 },
        { header: 'Rev', key: 'rev' },
        { header: 'Action', key: 'action' },
        { header: 'Actor', key: 'actor', width: 22 },
        { header: 'Role', key: 'role' },
        { header: 'Remarks', key: 'remarks', width: 34 },
        { header: 'Timestamp', key: 'ts', width: 22 },
      ];
      const prodLineById = new Map(db.hourlyProduction.map((p) => [p.id, p.lineId]));
      rows = db.productionApprovals
        .filter((pa) => {
          if (currentUser?.roleCode === 'ADMIN' && lineFilter === 'ALL') return true;
          const pLineId = prodLineById.get(pa.hourlyProductionId);
          if (!pLineId || !lineIds.has(pLineId)) return false;
          return lineFilter === 'ALL' ? true : pLineId === lineFilter;
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 150)
        .map((pa) => ({
          subId: pa.submissionId,
          rev: `#${pa.revisionNumber}`,
          action: pa.action,
          actor: `${pa.actorName} (${pa.actorCode})`,
          role: pa.actorRole,
          remarks: pa.remarks,
          ts: new Date(pa.createdAt).toLocaleString(),
        }));
    }

    return { columns, rows, summaryPairs };
  }, [db, reportType, fromDate, toDate, lineFilter, lineIds, lines, officialOnly, currentUser?.roleCode]);

  if (!currentUser) return null;

  const handleExport = (format: 'xlsx' | 'pdf') => {
    const label = REPORT_OPTIONS.find((r) => r.id === reportType)?.label || reportType;
    triggerLoader(
      'sync',
      `GENERATING ${format.toUpperCase()} — ${label.toUpperCase()}`,
      550,
    );
    const payload = {
      title: `${label} Report`,
      subtitle: `${formatShortDate(fromDate)} to ${formatShortDate(toDate)} • ${
        officialOnly ? 'Approved Official Totals' : 'Includes Pending/Rejected'
      }`,
      fileName: `prodtrack-${reportType.toLowerCase()}-${fromDate}-to-${toDate}`,
      columns: builtReport.columns,
      rows: builtReport.rows,
      summaryPairs: builtReport.summaryPairs,
    };
    if (format === 'xlsx') {
      exportToExcel(payload);
    } else {
      exportToPDF(payload);
    }
    pushToast({
      type: 'success',
      title: `${format.toUpperCase()} Report Exported`,
      description: `Downloaded ${payload.fileName}.${format}`,
    });
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Production Reports & Exports"
        subtitle="Generate official hourly, daily, weekly, monthly, shortage, and approval reports in Excel or PDF."
        actions={
          <>
            <button type="button" onClick={() => handleExport('xlsx')} className="btn-success">
              <FileSpreadsheet className="h-4 w-4" />
              Export Excel (.xlsx)
            </button>
            <button type="button" onClick={() => handleExport('pdf')} className="btn-primary">
              <FileText className="h-4 w-4" />
              Export PDF (.pdf)
            </button>
          </>
        }
      />

      {/* Filters */}
      <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
        <div>
          <label className="label-text">Report Type</label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
            className="input-field"
          >
            {REPORT_OPTIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label-text">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="label-text">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="label-text">Production Line</label>
          <select value={lineFilter} onChange={(e) => setLineFilter(e.target.value)} className="input-field">
            <option value="ALL">All Assigned Lines</option>
            {lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 cursor-pointer text-xs font-semibold text-navy-900">
          <input
            type="checkbox"
            checked={officialOnly}
            onChange={(e) => setOfficialOnly(e.target.checked)}
            className="rounded border-slate-300 text-navy-900 focus:ring-navy-700"
          />
          Approved Official Totals Only
        </label>
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {builtReport.summaryPairs.map((item) => (
          <div key={item.label} className="card px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{item.label}</p>
            <p className="text-xl font-bold text-navy-900 tabular-nums mt-1">{item.value}</p>
          </div>
        ))}
      </div>

      {/* Table Preview */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Report Preview ({builtReport.rows.length} rows)
          </p>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Download className="h-3.5 w-3.5" />
            Ready to export
          </span>
        </div>
        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full">
            <thead className="sticky top-0 z-10">
              <tr>
                {builtReport.columns.map((c) => (
                  <th key={c.key} className="table-th">
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {builtReport.rows.length === 0 ? (
                <tr>
                  <td colSpan={builtReport.columns.length} className="text-center py-12 text-sm text-slate-400">
                    No records match the selected date range and filters.
                  </td>
                </tr>
              ) : (
                builtReport.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {builtReport.columns.map((c) => (
                      <td key={c.key} className="table-td tabular-nums">
                        {String(row[c.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
