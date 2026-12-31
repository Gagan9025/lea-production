import React, { useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { getAccessibleLines, getHourlySlots } from '@/services/dataService';
import { formatNumber, formatPercent, formatTime12h } from '@/lib/calculations';
import { SectionHeader, StatusBadge } from './ui';

export const HourlyBoardView: React.FC<{ initialLineId?: string }> = ({ initialLineId }) => {
  const { db, currentUser, selectedDate, selectedShiftId } = useApp();
  const lines = useMemo(
    () => (currentUser ? getAccessibleLines(currentUser, db) : []),
    [currentUser, db],
  );
  const [lineId, setLineId] = useState(initialLineId || lines[0]?.id || '');

  const activeLineId = lines.some((l) => l.id === lineId) ? lineId : lines[0]?.id || '';
  const slots = useMemo(
    () =>
      currentUser && activeLineId
        ? getHourlySlots(currentUser, selectedDate, activeLineId, selectedShiftId)
        : [],
    [currentUser, selectedDate, activeLineId, selectedShiftId, db],
  );

  if (!currentUser) return null;

  const dailyTarget = slots.reduce((s, r) => s + r.targetQty, 0);
  const approvedTotal = slots.filter((r) => r.status === 'APPROVED').reduce((s, r) => s + (r.actualQty || 0), 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Hourly Production Monitoring Table"
        subtitle="Full target, actual, shortage, excess, achievement %, cumulative target, cumulative actual, and remaining daily target."
        actions={
          <select
            value={activeLineId}
            onChange={(e) => setLineId(e.target.value)}
            className="input-field sm:w-56"
          >
            {lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.lineCode})
              </option>
            ))}
          </select>
        }
      />

      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-navy-900">
            Daily Target: <span className="tabular-nums">{formatNumber(dailyTarget)}</span> units
          </span>
          <span className="font-semibold text-emerald-700">
            Official Approved: <span className="tabular-nums">{formatNumber(approvedTotal)}</span> units
          </span>
          <span className="font-semibold text-slate-600">
            Remaining (Official): <span className="tabular-nums">{formatNumber(Math.max(0, dailyTarget - approvedTotal))}</span> units
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Hour</th>
                <th className="table-th text-right">Target</th>
                <th className="table-th text-right">Actual</th>
                <th className="table-th text-right">Shortage</th>
                <th className="table-th text-right">Excess</th>
                <th className="table-th text-right">Ach %</th>
                <th className="table-th text-right">Cum. Target</th>
                <th className="table-th text-right">Cum. Approved</th>
                <th className="table-th text-right">Remaining</th>
                <th className="table-th">Shortage Reason &amp; Remarks</th>
                <th className="table-th">Status</th>
              </tr>
            </thead>
            <tbody>
              {slots.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-sm text-slate-400">
                    No hourly targets configured for this line, date, and shift.
                  </td>
                </tr>
              ) : (
                slots.map((row) => {
                  const reasonName = row.production?.shortageReasonId
                    ? db.shortageReasons.find((r) => r.id === row.production!.shortageReasonId)?.name
                    : null;
                  return (
                    <tr key={row.hourNo} className="hover:bg-slate-50/70">
                      <td className="table-td">
                        <p className="font-bold text-navy-900">{row.hourLabel}</p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {formatTime12h(row.startTime)}–{formatTime12h(row.endTime)}
                        </p>
                      </td>
                      <td className="table-td text-right font-semibold tabular-nums">{formatNumber(row.targetQty)}</td>
                      <td className="table-td text-right font-bold text-navy-900 tabular-nums">
                        {row.actualQty === null ? <span className="text-slate-400 font-normal">—</span> : formatNumber(row.actualQty)}
                      </td>
                      <td className="table-td text-right tabular-nums text-rose-600 font-medium">
                        {row.shortageQty > 0 ? formatNumber(row.shortageQty) : '—'}
                      </td>
                      <td className="table-td text-right tabular-nums text-emerald-600 font-medium">
                        {row.excessQty > 0 ? formatNumber(row.excessQty) : '—'}
                      </td>
                      <td className="table-td text-right font-semibold tabular-nums">
                        {formatPercent(row.achievementPct)}
                      </td>
                      <td className="table-td text-right text-slate-600 tabular-nums">{formatNumber(row.cumulativeTarget)}</td>
                      <td className="table-td text-right font-semibold text-emerald-700 tabular-nums">
                        {formatNumber(row.cumulativeActualApproved)}
                      </td>
                      <td className="table-td text-right text-slate-600 tabular-nums">
                        {formatNumber(row.remainingDailyTargetApproved)}
                      </td>
                      <td className="table-td whitespace-normal max-w-[230px]">
                        {reasonName && (
                          <span className="inline-block rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 mb-0.5">
                            {reasonName}
                          </span>
                        )}
                        <p className="text-xs text-slate-600 leading-snug">
                          {row.production?.shortageRemarks || (row.status === 'NOT_SUBMITTED' ? 'Not entered yet' : '—')}
                        </p>
                        {row.production?.rejectionReason && (
                          <p className="text-[11px] font-medium text-rose-700 mt-1">
                            Rejection: {row.production.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="table-td">
                        <StatusBadge status={row.status} locked={row.production?.isLocked} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
