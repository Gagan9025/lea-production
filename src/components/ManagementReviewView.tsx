import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Download,
  Factory,
  FileText,
  Filter,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { getAccessibleLines } from '@/services/dataService';
import { exportToExcel, exportToPDF } from '@/services/exportService';
import { formatNumber, formatPercent, formatShortDate, formatTime12h, round2, round3 } from '@/lib/calculations';
import { cn } from '@/lib/utils';
import { StatusBadge } from './ui';

export type ReviewMode = 'PM' | 'FM';

interface DropRow {
  id: string;
  zoneId: string;
  zoneCode: string;
  lineId: string;
  lineName: string;
  hourNo: number;
  hourLabel: string;
  timeRange: string;
  targetQty: number;
  actualQty: number;
  dropQty: number;
  reasonName: string;
  remarks: string;
  supervisorName: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'RESUBMITTED' | 'NOT_SUBMITTED';
}

/**
 * Dedicated executive review page for:
 *  - PM (Production Manager Review): Daily Target, Hourly Actuals, Drop Carry-Forward & Line Action List
 *  - FM (Factory Manager Review): Zone Scorecards, Top Drop Reasons & Highlighted Critical Drops
 */
export const ManagementReviewView: React.FC<{ mode: ReviewMode }> = ({ mode }) => {
  const { db, currentUser, selectedDate, selectedShiftId, pushToast, triggerLoader } = useApp();
  const [includePending, setIncludePending] = useState(true);
  const [onlyDrops, setOnlyDrops] = useState(false);
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');

  const lines = useMemo(
    () => (currentUser ? getAccessibleLines(currentUser, db) : []),
    [currentUser, db],
  );
  const shift = db.shifts.find((s) => s.id === selectedShiftId) || db.shifts[0];
  const baseSlots = shift?.hourSlots || [];

  const hourSlots = useMemo(() => {
    const map = new Map<number, { hourNo: number; label: string; startTime: string; endTime: string }>();
    for (const s of baseSlots) map.set(s.hourNo, s);
    const allowedIds = new Set(lines.map((l) => l.id));
    for (const ht of db.hourlyTargets) {
      if (
        ht.productionDate === selectedDate &&
        ht.shiftId === selectedShiftId &&
        allowedIds.has(ht.lineId) &&
        !map.has(ht.hourNo)
      ) {
        map.set(ht.hourNo, {
          hourNo: ht.hourNo,
          label: ht.hourLabel,
          startTime: ht.startTime,
          endTime: ht.endTime,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.hourNo - b.hourNo);
  }, [baseSlots, db.hourlyTargets, selectedDate, selectedShiftId, lines]);

  const visibleZones = useMemo(() => {
    const activeIds = new Set(lines.map((l) => l.zoneId).filter(Boolean));
    return db.zones.filter((z) => activeIds.has(z.id));
  }, [db.zones, lines]);

  const reviewData = useMemo(() => {
    const activeZones =
      zoneFilter === 'ALL' ? visibleZones : visibleZones.filter((z) => z.id === zoneFilter);
    const activeZoneSet = new Set(activeZones.map((z) => z.id));
    const scopedLines = lines.filter((l) => l.zoneId && activeZoneSet.has(l.zoneId));

    const allDrops: DropRow[] = [];

    const lineDetails = scopedLines.map((line) => {
      const zone = db.zones.find((z) => z.id === line.zoneId);
      const supervisor = db.users.find(
        (u) => u.roleCode === 'SUPERIOR' && u.isActive && u.assignedLineIds.includes(line.id),
      );
      const lTargets = db.hourlyTargets.filter(
        (ht) => ht.productionDate === selectedDate && ht.shiftId === selectedShiftId && ht.lineId === line.id,
      );
      const lProds = db.hourlyProduction.filter(
        (hp) => hp.productionDate === selectedDate && hp.shiftId === selectedShiftId && hp.lineId === line.id,
      );

      let lineDropCount = 0;
      let lineDropQty = 0;
      let lineActual = 0;
      const lineDailyTarget = round3(lTargets.reduce((s, t) => s + t.targetQty, 0));

      const cells = hourSlots.map((slot) => {
        const tgt = lTargets.find((t) => t.hourNo === slot.hourNo)?.targetQty ?? 0;
        const prod = lProds.find((p) => p.hourNo === slot.hourNo) ?? null;

        let countedActual: number | null = null;
        if (prod) {
          if (prod.status === 'APPROVED') {
            countedActual = prod.actualQty;
          } else if (
            includePending &&
            (prod.status === 'PENDING_APPROVAL' || prod.status === 'RESUBMITTED')
          ) {
            countedActual = prod.actualQty;
          }
        }

        const isDrop = Boolean(prod && prod.shortageQty > 0);
        if (countedActual !== null) lineActual = round3(lineActual + countedActual);

        if (prod && isDrop) {
          lineDropCount += 1;
          lineDropQty = round3(lineDropQty + prod.shortageQty);
          const reasonName =
            db.shortageReasons.find((r) => r.id === prod.shortageReasonId)?.name ||
            'Unspecified Reason';
          const sup = db.users.find((u) => u.id === prod.lineSuperiorId) || supervisor;
          allDrops.push({
            id: prod.id,
            zoneId: zone?.id || '',
            zoneCode: zone?.zoneCode || '—',
            lineId: line.id,
            lineName: line.name,
            hourNo: slot.hourNo,
            hourLabel: slot.label,
            timeRange: `${formatTime12h(slot.startTime)}–${formatTime12h(slot.endTime)}`,
            targetQty: prod.targetQty,
            actualQty: prod.actualQty,
            dropQty: prod.shortageQty,
            reasonName,
            remarks: prod.shortageRemarks || 'No remarks provided',
            supervisorName: sup?.fullName || 'Unassigned',
            status: prod.status,
          });
        }

        return {
          hourNo: slot.hourNo,
          label: slot.label,
          targetQty: tgt,
          actualQty: countedActual,
          rawStatus: prod?.status ?? 'NOT_SUBMITTED',
          dropQty: isDrop && prod ? prod.shortageQty : 0,
          isDrop,
          isExcess: Boolean(countedActual !== null && countedActual > tgt),
        };
      });

      const variance = round3(lineActual - lineDailyTarget);
      const achPct = lineDailyTarget > 0 ? round2((lineActual / lineDailyTarget) * 100) : 0;
      const hasSubmitted = cells.some((c) => c.actualQty !== null);

      return {
        line,
        zoneCode: zone?.zoneCode || '—',
        supervisorName: supervisor?.fullName || 'Unassigned',
        supervisorCode: supervisor?.userCode || '',
        dailyTarget: lineDailyTarget,
        actualTotal: lineActual,
        variance,
        achPct,
        dropCount: lineDropCount,
        dropQty: lineDropQty,
        hasSubmitted,
        cells,
      };
    });

    // Zone scorecards with exact hourly drop carry-forward
    const zoneScorecards = activeZones.map((zone) => {
      const zLines = lineDetails.filter((ld) => ld.line.zoneId === zone.id);
      const incharge = db.users.find(
        (u) => u.roleCode === 'INCHARGE' && u.isActive && u.assignedZoneIds?.includes(zone.id),
      );
      let runningDrop = 0;
      const hourly = hourSlots.map((slot, idx) => {
        const baseTarget = round3(zLines.reduce((s, ld) => s + (ld.cells[idx]?.targetQty ?? 0), 0));
        const actual = round3(zLines.reduce((s, ld) => s + (ld.cells[idx]?.actualQty ?? 0), 0));
        const hasEntry = zLines.some((ld) => ld.cells[idx]?.actualQty !== null);
        const carryIn = runningDrop;
        const revisedTarget = round3(baseTarget + carryIn);
        let balance: number | null = null;
        if (hasEntry) {
          balance = round3(actual - revisedTarget);
          runningDrop = balance < 0 ? round3(Math.abs(balance)) : 0;
        }
        return {
          hourNo: slot.hourNo,
          label: slot.label,
          baseTarget,
          carryIn,
          revisedTarget,
          actual,
          hasEntry,
          balance,
        };
      });

      const target = round3(zLines.reduce((s, ld) => s + ld.dailyTarget, 0));
      const actual = round3(zLines.reduce((s, ld) => s + ld.actualTotal, 0));
      const variance = round3(actual - target);
      const achPct = target > 0 ? round2((actual / target) * 100) : 0;
      const dropCount = zLines.reduce((s, ld) => s + ld.dropCount, 0);
      const dropQty = round3(zLines.reduce((s, ld) => s + ld.dropQty, 0));
      const health: 'ON_TRACK' | 'WATCH' | 'CRITICAL' | 'WAITING' =
        actual === 0
          ? 'WAITING'
          : achPct >= 95
            ? 'ON_TRACK'
            : achPct >= 80
              ? 'WATCH'
              : 'CRITICAL';

      return {
        zone,
        incharge,
        lineCount: zLines.length,
        target,
        actual,
        variance,
        achPct,
        dropCount,
        dropQty,
        activeCarryForward: runningDrop,
        health,
        hourly,
      };
    });

    // Plant-wide totals
    const totalTarget = round3(lineDetails.reduce((s, ld) => s + ld.dailyTarget, 0));
    const totalActual = round3(lineDetails.reduce((s, ld) => s + ld.actualTotal, 0));
    const totalVariance = round3(totalActual - totalTarget);
    const achPct = totalTarget > 0 ? round2((totalActual / totalTarget) * 100) : 0;
    const totalDropUnits = round3(allDrops.reduce((s, d) => s + d.dropQty, 0));
    const linesWithDrops = lineDetails.filter((ld) => ld.dropCount > 0).length;
    const linesOnTarget = lineDetails.filter((ld) => ld.hasSubmitted && ld.dropCount === 0).length;
    const activeCarryForward = round3(
      zoneScorecards.reduce((s, z) => s + z.activeCarryForward, 0),
    );

    // Top drop reasons Pareto (especially valuable for FM Review)
    const reasonMap = new Map<string, { qty: number; count: number }>();
    for (const d of allDrops) {
      const prev = reasonMap.get(d.reasonName) || { qty: 0, count: 0 };
      reasonMap.set(d.reasonName, {
        qty: round3(prev.qty + d.dropQty),
        count: prev.count + 1,
      });
    }
    const reasonBreakdown = Array.from(reasonMap.entries())
      .map(([name, info]) => ({
        name,
        qty: info.qty,
        count: info.count,
        sharePct: totalDropUnits > 0 ? round2((info.qty / totalDropUnits) * 100) : 0,
      }))
      .sort((a, b) => b.qty - a.qty);

    // Hourly totals across all scoped zones
    const hourlySummary = hourSlots.map((slot, idx) => {
      const baseTarget = round3(zoneScorecards.reduce((s, z) => s + (z.hourly[idx]?.baseTarget ?? 0), 0));
      const carryIn = round3(zoneScorecards.reduce((s, z) => s + (z.hourly[idx]?.carryIn ?? 0), 0));
      const revisedTarget = round3(baseTarget + carryIn);
      const actual = round3(zoneScorecards.reduce((s, z) => s + (z.hourly[idx]?.actual ?? 0), 0));
      const hasEntry = zoneScorecards.some((z) => z.hourly[idx]?.hasEntry);
      const balance = hasEntry
        ? round3(zoneScorecards.reduce((s, z) => s + (z.hourly[idx]?.balance ?? 0), 0))
        : null;
      return {
        hourNo: slot.hourNo,
        label: slot.label,
        isOt: slot.label.startsWith('OT'),
        baseTarget,
        carryIn,
        revisedTarget,
        actual,
        hasEntry,
        balance,
        dropCount: allDrops.filter((d) => d.hourNo === slot.hourNo).length,
      };
    });

    const sortedLines = [...lineDetails]
      .filter((ld) => (!onlyDrops ? true : ld.dropCount > 0))
      .sort((a, b) => b.dropQty - a.dropQty || a.line.name.localeCompare(b.line.name));

    const sortedDrops = [...allDrops].sort(
      (a, b) => b.dropQty - a.dropQty || a.hourNo - b.hourNo,
    );

    return {
      totalTarget,
      totalActual,
      totalVariance,
      achPct,
      totalDropUnits,
      linesWithDrops,
      linesOnTarget,
      activeCarryForward,
      zoneScorecards,
      lineDetails: sortedLines,
      allDrops: sortedDrops,
      reasonBreakdown,
      hourlySummary,
    };
  }, [db, lines, visibleZones, zoneFilter, hourSlots, selectedDate, selectedShiftId, includePending, onlyDrops]);

  if (!currentUser) return null;

  const isFM = mode === 'FM';
  const title = isFM ? 'FM Review — Factory Manager Summary' : 'PM Review — Production Manager Sheet';
  const subtitle = isFM
    ? `Executive daily target, zone scorecards, top drop reasons & critical drops • ${formatShortDate(selectedDate)}`
    : `Daily target vs hourly actual across every line with highlighted drops & carry-forward • ${formatShortDate(selectedDate)}`;

  const handleExport = (format: 'xlsx' | 'pdf') => {
    triggerLoader('sync', `GENERATING ${mode} REVIEW ${format.toUpperCase()}`, 500);
    const payload = {
      title,
      subtitle: `${formatShortDate(selectedDate)} • ${includePending ? 'Includes Pending' : 'Official Approved'}`,
      fileName: `${mode}_Review_${selectedDate}`,
      summaryPairs: [
        { label: 'Daily Target', value: formatNumber(reviewData.totalTarget) },
        { label: 'Total Actual', value: formatNumber(reviewData.totalActual) },
        { label: 'Total Drop (Pcs)', value: formatNumber(reviewData.totalDropUnits) },
        { label: 'Achievement %', value: formatPercent(reviewData.achPct) },
      ],
      columns: [
        { header: 'Zone', key: 'zone' },
        { header: 'Line', key: 'line' },
        { header: 'Supervisor', key: 'supervisor' },
        { header: 'Daily Target', key: 'target' },
        { header: 'Actual', key: 'actual' },
        ...hourSlots.map((s) => ({ header: s.label, key: `h_${s.hourNo}` })),
        { header: 'Drop Pcs', key: 'drop' },
        { header: 'Variance', key: 'variance' },
        { header: 'Ach %', key: 'ach' },
      ],
      rows: reviewData.lineDetails.map((ld) => {
        const row: Record<string, string | number> = {
          zone: ld.zoneCode,
          line: ld.line.name,
          supervisor: ld.supervisorName,
          target: ld.dailyTarget,
          actual: ld.actualTotal,
          drop: ld.dropQty,
          variance: ld.variance,
          ach: formatPercent(ld.achPct),
        };
        for (const c of ld.cells) {
          row[`h_${c.hourNo}`] = c.actualQty !== null ? `${c.actualQty}/${c.targetQty}` : `—/${c.targetQty}`;
        }
        return row;
      }),
    };
    if (format === 'xlsx') exportToExcel(payload);
    else exportToPDF(payload);
    pushToast({
      type: 'success',
      title: `${mode} Review exported`,
      description: `${payload.fileName}.${format} downloaded.`,
    });
  };

  return (
    <div className="space-y-5">
      {/* ================================================================
          EXECUTIVE HEADER BANNER (Distinct styling for PM vs FM Review)
         ================================================================ */}
      <div
        className="card overflow-hidden border-navy-900/20 shadow-elevated text-white relative"
        style={{
          background: isFM
            ? 'linear-gradient(135deg, #1E110A 0%, #3B1A12 50%, #0B1F3A 100%)'
            : 'linear-gradient(135deg, #061224 0%, #0B1F3A 55%, #12315A 100%)',
        }}
      >
        <div
          className={cn(
            'absolute bottom-0 inset-x-0 h-1',
            isFM
              ? 'bg-gradient-to-r from-[#C8102E] via-[#F59E0B] to-[#C8102E]'
              : 'bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-300',
          )}
        />
        <div className="p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={cn(
                    'rounded px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.18em] border',
                    isFM
                      ? 'bg-amber-400/20 border-amber-300/50 text-amber-200'
                      : 'bg-sky-400/20 border-sky-300/40 text-sky-200',
                  )}
                >
                  {isFM ? 'Factory Manager Review' : 'Production Manager Review'}
                </span>
                <span className="text-[11px] font-semibold text-slate-300">
                  {formatShortDate(selectedDate)} • {includePending ? 'Live incl. Pending' : 'Official Approved'}
                </span>
              </div>
              <h2 className="mt-1.5 text-lg sm:text-xl font-extrabold tracking-tight text-white">
                {title}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">{subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex rounded-lg bg-white/10 p-0.5 text-[11px] border border-white/15">
                <button
                  type="button"
                  onClick={() => setIncludePending(true)}
                  className={cn(
                    'rounded-md px-2.5 py-1 font-bold transition-colors',
                    includePending ? 'bg-amber-400 text-navy-950' : 'text-slate-200 hover:bg-white/10',
                  )}
                >
                  Live (+Pending)
                </button>
                <button
                  type="button"
                  onClick={() => setIncludePending(false)}
                  className={cn(
                    'rounded-md px-2.5 py-1 font-bold transition-colors',
                    !includePending ? 'bg-white text-navy-900' : 'text-slate-200 hover:bg-white/10',
                  )}
                >
                  Approved Only
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
              >
                <Download className="h-3.5 w-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => handleExport('pdf')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-navy-950 hover:bg-amber-300"
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </button>
            </div>
          </div>

          {/* 5 Simple Understandable Top KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-4">
            <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Daily Target
              </p>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                {formatNumber(reviewData.totalTarget)}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">{reviewData.lineDetails.length} line(s)</p>
            </div>

            <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Actual Produced
              </p>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-emerald-300 tabular-nums">
                {formatNumber(reviewData.totalActual)}
              </p>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-400"
                  style={{ width: `${Math.min(100, Math.max(0, reviewData.achPct))}%` }}
                />
              </div>
            </div>

            <div
              className={cn(
                'rounded-xl border p-3.5',
                reviewData.totalDropUnits > 0
                  ? 'bg-rose-600/35 border-rose-400/60 ring-1 ring-rose-400/40'
                  : 'bg-white/[0.08] border-white/10',
              )}
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-rose-100 flex items-center gap-1">
                {reviewData.totalDropUnits > 0 && <AlertTriangle className="h-3.5 w-3.5" />}
                Total Drop (Pcs)
              </p>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                {reviewData.totalDropUnits > 0 ? `-${formatNumber(reviewData.totalDropUnits)}` : '0'}
              </p>
              <p className="text-[10px] text-rose-100/90 mt-0.5">
                {reviewData.allDrops.length} drop entr{reviewData.allDrops.length === 1 ? 'y' : 'ies'}
              </p>
            </div>

            <div className="rounded-xl bg-white/[0.08] border border-white/10 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Achievement %
              </p>
              <p className="mt-1 text-xl sm:text-2xl font-extrabold text-amber-300 tabular-nums">
                {formatPercent(reviewData.achPct)}
              </p>
              <p className="text-[10px] text-slate-300 mt-0.5">
                {reviewData.totalVariance >= 0
                  ? `+${formatNumber(reviewData.totalVariance)} ahead`
                  : `${formatNumber(reviewData.totalVariance)} vs daily`}
              </p>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-xl bg-white/[0.08] border border-white/10 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Lines Status
              </p>
              <div className="mt-1.5 flex items-center gap-3 text-sm font-extrabold tabular-nums">
                <span className="text-emerald-300">{reviewData.linesOnTarget} OK</span>
                <span className="text-rose-300">{reviewData.linesWithDrops} Drop</span>
              </div>
              <p className="text-[10px] text-slate-300 mt-1">
                {reviewData.activeCarryForward > 0
                  ? `Carry-fwd: +${formatNumber(reviewData.activeCarryForward)} pcs`
                  : 'No carry-over shortage'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setZoneFilter('ALL')}
            className={cn(
              'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors',
              zoneFilter === 'ALL'
                ? 'bg-navy-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50',
            )}
          >
            All Zones ({visibleZones.length})
          </button>
          {visibleZones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setZoneFilter(z.id)}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors',
                zoneFilter === z.id
                  ? 'bg-navy-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50',
              )}
            >
              {z.zoneCode}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setOnlyDrops((v) => !v)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors',
            onlyDrops
              ? 'bg-rose-600 border-rose-600 text-white shadow-sm'
              : 'bg-white border-rose-200 text-rose-700 hover:bg-rose-50',
          )}
        >
          <Filter className="h-3.5 w-3.5" />
          {onlyDrops ? 'Showing Drops Only' : 'Highlight Drops Only'}
        </button>
      </div>

      {/* ================================================================
          HIGHLIGHTED HOURLY SUMMARY STRIP (Easy at-a-glance drop view)
         ================================================================ */}
      <div className="card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-navy-900">
              Hourly Target vs Actual (Red = Drop Highlight)
            </h3>
            <p className="text-[11px] text-slate-500">
              Dropped pieces from any hour are automatically added to the next hour target
            </p>
          </div>
          {reviewData.activeCarryForward > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2.5 py-1 text-[11px] font-bold text-rose-700 shrink-0">
              <TrendingDown className="h-3.5 w-3.5" />
              +{formatNumber(reviewData.activeCarryForward)} carry-fwd
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {reviewData.hourlySummary.map((h) => {
            const dropped = h.balance !== null && h.balance < 0;
            const recovered = h.balance !== null && h.balance >= 0;
            return (
              <div
                key={h.hourNo}
                className={cn(
                  'rounded-xl border-2 p-3 text-center tabular-nums transition-all',
                  dropped
                    ? 'border-rose-500 bg-rose-50 shadow-sm'
                    : recovered
                      ? 'border-emerald-400 bg-emerald-50/70'
                      : h.carryIn > 0
                        ? 'border-amber-400 bg-amber-50/70'
                        : 'border-slate-200 bg-slate-50/60',
                )}
              >
                <div className="flex items-center justify-center gap-1">
                  <span className={cn('text-[11px] font-extrabold', h.isOt ? 'text-amber-700' : 'text-navy-900')}>
                    {h.label}
                  </span>
                  {h.carryIn > 0 && (
                    <span className="rounded bg-amber-500 px-1 text-[9px] font-bold text-white">
                      +{formatNumber(h.carryIn)}
                    </span>
                  )}
                </div>
                <p className={cn('mt-1 text-lg font-extrabold leading-none', dropped ? 'text-rose-700' : 'text-navy-900')}>
                  {h.hasEntry ? formatNumber(h.actual) : '—'}
                </p>
                <p className="text-[10px] font-semibold text-slate-500 mt-1">
                  Tgt: {formatNumber(h.revisedTarget)}
                </p>
                {dropped ? (
                  <p className="mt-1.5 rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                    DROP {formatNumber(h.balance)}
                  </p>
                ) : recovered ? (
                  <p className="mt-1.5 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {h.balance! > 0 ? `+${formatNumber(h.balance)} OK` : 'TARGET ✓'}
                  </p>
                ) : (
                  <p className="mt-1.5 rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    Pending
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ================================================================
          ZONE SCORECARDS (Featured prominently in FM Review)
         ================================================================ */}
      {isFM && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {reviewData.zoneScorecards.map((zs) => {
            const pillStyle =
              zs.health === 'CRITICAL'
                ? 'bg-rose-600 text-white'
                : zs.health === 'WATCH'
                  ? 'bg-amber-500 text-white'
                  : zs.health === 'ON_TRACK'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 text-slate-600';
            const pillLabel =
              zs.health === 'CRITICAL'
                ? 'CRITICAL DROP'
                : zs.health === 'WATCH'
                  ? 'NEEDS ATTENTION'
                  : zs.health === 'ON_TRACK'
                    ? 'ON TRACK'
                    : 'WAITING';
            return (
              <div
                key={zs.zone.id}
                className={cn(
                  'card p-4 border-l-4',
                  zs.health === 'CRITICAL'
                    ? 'border-l-rose-600'
                    : zs.health === 'WATCH'
                      ? 'border-l-amber-500'
                      : zs.health === 'ON_TRACK'
                        ? 'border-l-emerald-500'
                        : 'border-l-slate-300',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-extrabold text-navy-900">
                      {zs.zone.zoneCode}
                    </span>
                    <p className="text-[11px] text-slate-500">
                      In-charge: {zs.incharge?.fullName || 'Unassigned'} • {zs.lineCount} lines
                    </p>
                  </div>
                  <span className={cn('rounded-full px-2.5 py-0.5 text-[10px] font-extrabold', pillStyle)}>
                    {pillLabel}
                  </span>
                </div>

                <div className="mt-3 flex items-baseline justify-between tabular-nums">
                  <div>
                    <p className="text-2xl font-extrabold text-navy-900">{formatNumber(zs.actual)}</p>
                    <p className="text-[11px] text-slate-500">of {formatNumber(zs.target)} daily target</p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-extrabold text-navy-900">{formatPercent(zs.achPct)}</p>
                    <p
                      className={cn(
                        'text-xs font-bold',
                        zs.variance < 0 ? 'text-rose-600' : 'text-emerald-600',
                      )}
                    >
                      {zs.variance > 0 ? `+${formatNumber(zs.variance)}` : formatNumber(zs.variance)} pcs
                    </p>
                  </div>
                </div>

                <div className="mt-2.5 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full',
                      zs.health === 'CRITICAL'
                        ? 'bg-rose-500'
                        : zs.health === 'WATCH'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500',
                    )}
                    style={{ width: `${Math.min(100, Math.max(0, zs.achPct))}%` }}
                  />
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                  <span className={cn('font-bold', zs.dropQty > 0 ? 'text-rose-700' : 'text-emerald-700')}>
                    {zs.dropQty > 0
                      ? `${zs.dropCount} drop(s) • -${formatNumber(zs.dropQty)} pcs`
                      : 'No drops recorded ✓'}
                  </span>
                  {zs.activeCarryForward > 0 && (
                    <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                      <ArrowRight className="h-3 w-3" />+{formatNumber(zs.activeCarryForward)} next hr
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================
          FM REVIEW: TOP DROP REASONS RANKING (Instant executive clarity)
         ================================================================ */}
      {isFM && (
        <div className="card p-5">
          <div className="flex items-center gap-2 mb-3">
            <Award className="h-4 w-4 text-rose-600" />
            <h3 className="text-sm font-bold text-navy-900">
              Top Drop Reasons (Biggest Impact First)
            </h3>
          </div>
          {reviewData.reasonBreakdown.length === 0 ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              Zero production drops recorded for this date.
            </div>
          ) : (
            <div className="space-y-3">
              {reviewData.reasonBreakdown.map((r) => (
                <div key={r.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-navy-900">
                      {r.name}{' '}
                      <span className="font-medium text-slate-400">
                        ({r.count} incident{r.count > 1 ? 's' : ''})
                      </span>
                    </span>
                    <span className="font-extrabold text-rose-700 tabular-nums">
                      -{formatNumber(r.qty)} pcs ({formatPercent(r.sharePct)})
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-600 to-amber-500"
                      style={{ width: `${Math.min(100, Math.max(4, r.sharePct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          PM REVIEW: LINE-BY-LINE DAILY TARGET VS HOURLY ACTUAL TABLE
         ================================================================ */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Factory className="h-4 w-4 text-navy-900" />
            <h3 className="text-sm font-bold text-navy-900">
              {isFM ? 'Line Performance Summary (Drops Highlighted First)' : 'Daily Target vs Hourly Actual — Line-by-Line'}
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-full px-2.5 py-0.5">
            Red Cell = Drop Below Target
          </span>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-100">
          {reviewData.lineDetails.map((ld) => (
            <div
              key={ld.line.id}
              className={cn(
                'p-4 space-y-2.5',
                ld.dropQty > 0 ? 'bg-rose-50/40 border-l-4 border-l-rose-500' : 'bg-white',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold bg-slate-100 px-1.5 py-0.5 rounded text-navy-900">
                      {ld.zoneCode}
                    </span>
                    <span className="text-sm font-extrabold text-navy-900">{ld.line.name}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">Supervisor: {ld.supervisorName}</p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-sm font-extrabold text-navy-900">
                    {formatNumber(ld.actualTotal)}{' '}
                    <span className="text-xs font-medium text-slate-400">/ {formatNumber(ld.dailyTarget)}</span>
                  </p>
                  <p className={cn('text-[11px] font-bold', ld.dropQty > 0 ? 'text-rose-600' : 'text-emerald-600')}>
                    {ld.dropQty > 0 ? `DROP -${formatNumber(ld.dropQty)}` : formatPercent(ld.achPct)}
                  </p>
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {ld.cells.map((c) => (
                  <div
                    key={c.hourNo}
                    className={cn(
                      'shrink-0 min-w-[58px] rounded-lg border px-2 py-1.5 text-center tabular-nums text-[10px]',
                      c.isDrop
                        ? 'border-rose-400 bg-rose-100 text-rose-900 font-extrabold'
                        : c.actualQty !== null
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900 font-bold'
                          : 'border-slate-200 bg-slate-50 text-slate-400',
                    )}
                  >
                    <p className="text-[9px] font-bold opacity-75">{c.label}</p>
                    <p>{c.actualQty !== null ? formatNumber(c.actualQty) : '—'}</p>
                    <p className="text-[8px] opacity-75">/{formatNumber(c.targetQty)}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="table-th sticky left-0 z-10 bg-slate-50">Line / Supervisor</th>
                <th className="table-th text-right">Daily Tgt</th>
                {hourSlots.map((slot) => (
                  <th
                    key={slot.hourNo}
                    className={cn(
                      'table-th text-center px-2',
                      slot.label.startsWith('OT') && 'bg-amber-50 text-amber-800',
                    )}
                  >
                    {slot.label}
                  </th>
                ))}
                <th className="table-th text-right">Actual</th>
                <th className="table-th text-right bg-rose-50 text-rose-800">Drop Pcs</th>
                <th className="table-th text-right">Ach %</th>
              </tr>
            </thead>
            <tbody>
              {reviewData.lineDetails.length === 0 ? (
                <tr>
                  <td colSpan={hourSlots.length + 5} className="py-10 text-center text-slate-400">
                    No matching lines for this filter.
                  </td>
                </tr>
              ) : (
                reviewData.lineDetails.map((ld) => (
                  <tr
                    key={ld.line.id}
                    className={cn(
                      'transition-colors',
                      ld.dropQty > 0 ? 'bg-rose-50/25 hover:bg-rose-50/60' : 'hover:bg-slate-50',
                    )}
                  >
                    <td
                      className={cn(
                        'table-td sticky left-0 border-r border-slate-100',
                        ld.dropQty > 0 ? 'bg-rose-50/80 border-l-4 border-l-rose-500' : 'bg-white',
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[9px] font-bold bg-slate-200/80 px-1.5 py-0.5 rounded text-navy-900">
                          {ld.zoneCode}
                        </span>
                        <span className="font-bold text-navy-900">{ld.line.name}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">{ld.supervisorName}</p>
                    </td>
                    <td className="table-td text-right font-semibold tabular-nums text-slate-700">
                      {formatNumber(ld.dailyTarget)}
                    </td>
                    {ld.cells.map((c) => (
                      <td
                        key={c.hourNo}
                        className={cn(
                          'table-td text-center px-2 tabular-nums',
                          c.isDrop
                            ? 'bg-rose-100 text-rose-900 font-extrabold ring-1 ring-inset ring-rose-300'
                            : c.actualQty !== null
                              ? 'bg-emerald-50/70 text-emerald-900 font-semibold'
                              : 'text-slate-400',
                        )}
                      >
                        <div>{c.actualQty !== null ? formatNumber(c.actualQty) : '—'}</div>
                        <div className="text-[9px] opacity-70">/{formatNumber(c.targetQty)}</div>
                        {c.isDrop && (
                          <div className="text-[9px] font-extrabold text-rose-700">
                            -{formatNumber(c.dropQty)}
                          </div>
                        )}
                      </td>
                    ))}
                    <td className="table-td text-right font-extrabold text-navy-900 tabular-nums">
                      {formatNumber(ld.actualTotal)}
                    </td>
                    <td className="table-td text-right bg-rose-50/60 tabular-nums">
                      {ld.dropQty > 0 ? (
                        <span className="inline-flex items-center rounded-md bg-rose-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
                          -{formatNumber(ld.dropQty)}
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-bold">0 ✓</span>
                      )}
                    </td>
                    <td className="table-td text-right font-bold tabular-nums text-navy-900">
                      {formatPercent(ld.achPct)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ================================================================
          HIGHLIGHTED DROP REASONS LOG (Both PM & FM see every exact reason)
         ================================================================ */}
      <div className="card overflow-hidden border-rose-200">
        <div className="px-5 py-3.5 bg-rose-600 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            <h3 className="text-sm font-bold">
              Highlighted Drop Alerts &amp; Exact Reasons ({reviewData.allDrops.length})
            </h3>
          </div>
          {reviewData.totalDropUnits > 0 && (
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-extrabold tabular-nums">
              Total Drop: -{formatNumber(reviewData.totalDropUnits)} pcs
            </span>
          )}
        </div>

        {reviewData.allDrops.length === 0 ? (
          <div className="p-6 text-center text-xs font-semibold text-emerald-700 bg-emerald-50/50 flex items-center justify-center gap-2">
            <TrendingUp className="h-4 w-4" />
            All entered hours met or exceeded target — no drops to highlight!
          </div>
        ) : (
          <div className="divide-y divide-rose-100">
            {reviewData.allDrops.map((d) => (
              <div
                key={d.id}
                className="px-5 py-3.5 bg-white hover:bg-rose-50/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-l-4 border-l-rose-500"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded bg-navy-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                      {d.zoneCode}
                    </span>
                    <span className="text-sm font-extrabold text-navy-900">{d.lineName}</span>
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                      {d.hourLabel} ({d.timeRange})
                    </span>
                    <span className="text-xs font-bold text-rose-700">{d.reasonName}</span>
                  </div>
                  <p className="text-xs text-slate-600">{d.remarks}</p>
                  <p className="text-[10px] text-slate-400">Supervisor: {d.supervisorName}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right tabular-nums">
                    <p className="text-xs font-semibold text-slate-500">
                      {formatNumber(d.actualQty)} / {formatNumber(d.targetQty)}
                    </p>
                    <p className="text-sm font-extrabold text-rose-600">
                      -{formatNumber(d.dropQty)} pcs
                    </p>
                  </div>
                  <StatusBadge status={d.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
