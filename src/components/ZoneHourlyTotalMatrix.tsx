import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Layers, TrendingDown, TrendingUp } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { getAccessibleLines } from '@/services/dataService';
import { formatNumber, formatPercent, formatTime12h, round2, round3 } from '@/lib/calculations';
import { cn } from '@/lib/utils';
import { StatusBadge } from './ui';
import type { HourlyProduction } from '@/types/domain';

interface DropDetailItem {
  id: string;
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
  status: HourlyProduction['status'];
}

/**
 * Zone-wise Hourly Production Subtotal Matrix + Drop Reason Drilldown
 * - Sums every line inside a zone across H1..H8 with a bold ZONE SUBTOTAL row.
 * - Whenever ANY line or hour inside a zone drops below target, surfaces the
 *   EXACT shortage reason, supervisor remarks, drop quantity, and status directly below.
 */
export const ZoneHourlyTotalMatrix: React.FC<{
  onOpenLine?: (lineId: string) => void;
}> = ({ onOpenLine }) => {
  const { db, currentUser, selectedDate, selectedShiftId } = useApp();
  const [includePending, setIncludePending] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string>('ALL');
  const [hourFilterByZone, setHourFilterByZone] = useState<Record<string, number | null>>({});

  const accessibleLines = useMemo(
    () => (currentUser ? getAccessibleLines(currentUser, db) : []),
    [currentUser, db],
  );
  const shift = db.shifts.find((s) => s.id === selectedShiftId) || db.shifts[0];
  const baseHourSlots = shift?.hourSlots || [];

  // Dynamically include any Overtime (OT1, OT2, ...) columns scheduled on visible lines for this date
  const hourSlots = useMemo(() => {
    const slotMap = new Map<number, { hourNo: number; label: string; startTime: string; endTime: string }>();
    for (const s of baseHourSlots) {
      slotMap.set(s.hourNo, s);
    }
    const lineIdSet = new Set(accessibleLines.map((l) => l.id));
    for (const ht of db.hourlyTargets) {
      if (
        ht.productionDate === selectedDate &&
        ht.shiftId === selectedShiftId &&
        lineIdSet.has(ht.lineId) &&
        !slotMap.has(ht.hourNo)
      ) {
        slotMap.set(ht.hourNo, {
          hourNo: ht.hourNo,
          label: ht.hourLabel,
          startTime: ht.startTime,
          endTime: ht.endTime,
        });
      }
    }
    return Array.from(slotMap.values()).sort((a, b) => a.hourNo - b.hourNo);
  }, [baseHourSlots, db.hourlyTargets, selectedDate, selectedShiftId, accessibleLines]);

  const visibleZones = useMemo(() => {
    const activeZoneIds = new Set(accessibleLines.map((l) => l.zoneId).filter(Boolean));
    return db.zones.filter((z) => {
      if (currentUser?.roleCode === 'ADMIN') return activeZoneIds.has(z.id) || z.isActive;
      return activeZoneIds.has(z.id);
    });
  }, [db.zones, accessibleLines, currentUser?.roleCode]);

  const allZonesMatrix = useMemo(() => {
    return visibleZones.map((zone) => {
      const zoneLines = accessibleLines.filter((l) => l.zoneId === zone.id);
      const incharge = db.users.find(
        (u) => u.roleCode === 'INCHARGE' && u.isActive && u.assignedZoneIds?.includes(zone.id),
      );

      const dropItems: DropDetailItem[] = [];

      const lineRows = zoneLines.map((line) => {
        const lineTargets = db.hourlyTargets.filter(
          (ht) => ht.productionDate === selectedDate && ht.shiftId === selectedShiftId && ht.lineId === line.id,
        );
        const lineProds = db.hourlyProduction.filter(
          (hp) => hp.productionDate === selectedDate && hp.shiftId === selectedShiftId && hp.lineId === line.id,
        );

        const cells = hourSlots.map((slot) => {
          const tgt = lineTargets.find((t) => t.hourNo === slot.hourNo)?.targetQty ?? 0;
          const prod = lineProds.find((p) => p.hourNo === slot.hourNo) ?? null;

          let countedQty: number | null = null;
          let isPendingOnly = false;
          if (prod) {
            if (prod.status === 'APPROVED') {
              countedQty = prod.actualQty;
            } else if (includePending && (prod.status === 'PENDING_APPROVAL' || prod.status === 'RESUBMITTED')) {
              countedQty = prod.actualQty;
              isPendingOnly = true;
            }

            // Capture EVERY drop (shortage below target) for this zone so In-charge always sees the exact reason
            if (prod.shortageQty > 0) {
              const reasonName =
                db.shortageReasons.find((r) => r.id === prod.shortageReasonId)?.name ||
                'Unspecified Reason';
              const sup = db.users.find((u) => u.id === prod.lineSuperiorId);
              dropItems.push({
                id: prod.id,
                lineId: line.id,
                lineName: line.name,
                hourNo: slot.hourNo,
                hourLabel: slot.label,
                timeRange: `${formatTime12h(slot.startTime)}–${formatTime12h(slot.endTime)}`,
                targetQty: prod.targetQty,
                actualQty: prod.actualQty,
                dropQty: prod.shortageQty,
                reasonName,
                remarks: prod.shortageRemarks || 'No detailed remarks recorded.',
                supervisorName: sup?.fullName || 'Unknown',
                status: prod.status,
              });
            }
          }

          return {
            hourNo: slot.hourNo,
            targetQty: tgt,
            actualQty: prod?.actualQty ?? null,
            countedQty,
            status: prod?.status ?? 'NOT_SUBMITTED',
            isPendingOnly,
            hasDrop: Boolean(prod && prod.shortageQty > 0),
          };
        });

        const totalTarget = round3(cells.reduce((s, c) => s + c.targetQty, 0));
        const totalActual = round3(cells.reduce((s, c) => s + (c.countedQty ?? 0), 0));
        const variance = round3(totalActual - totalTarget);
        const achPct = totalTarget > 0 ? round2((totalActual / totalTarget) * 100) : 0;

        return {
          line,
          cells,
          totalTarget,
          totalActual,
          variance,
          achPct,
        };
      });

      let zoneRunningDrop = 0;
      const hourlyTotals = hourSlots.map((slot, idx) => {
        const target = round3(lineRows.reduce((s, r) => s + (r.cells[idx]?.targetQty ?? 0), 0));
        const actual = round3(lineRows.reduce((s, r) => s + (r.cells[idx]?.countedQty ?? 0), 0));
        const hasEntry = lineRows.some((r) => r.cells[idx]?.countedQty !== null);
        const hourDrops = dropItems.filter((d) => d.hourNo === slot.hourNo);
        const totalDropQty = round3(hourDrops.reduce((s, d) => s + d.dropQty, 0));

        // Per-zone understandable carry-forward: dropped pcs from previous hour added directly to next hour
        const carryIn = zoneRunningDrop;
        const revisedTarget = round3(target + carryIn);
        let balance: number | null = null;
        let carryOut = carryIn;
        if (hasEntry) {
          balance = round3(actual - revisedTarget);
          carryOut = balance < 0 ? round3(Math.abs(balance)) : 0;
          zoneRunningDrop = carryOut;
        }

        return {
          hourNo: slot.hourNo,
          label: slot.label,
          target,
          carryIn,
          revisedTarget,
          actual,
          hasEntry,
          balance,
          carryOut,
          variance: round3(actual - target),
          dropCount: hourDrops.length,
          totalDropQty,
        };
      });

      const zoneTotalTarget = round3(lineRows.reduce((s, r) => s + r.totalTarget, 0));
      const zoneTotalActual = round3(lineRows.reduce((s, r) => s + r.totalActual, 0));
      const zoneVariance = round3(zoneTotalActual - zoneTotalTarget);
      const zoneAchPct = zoneTotalTarget > 0 ? round2((zoneTotalActual / zoneTotalTarget) * 100) : 0;
      const totalZoneDropUnits = round3(dropItems.reduce((s, d) => s + d.dropQty, 0));

      return {
        zone,
        incharge,
        lineRows,
        hourlyTotals,
        zoneTotalTarget,
        zoneTotalActual,
        zoneVariance,
        zoneAchPct,
        zoneActiveCarryForward: zoneRunningDrop,
        dropItems: dropItems.sort((a, b) => a.hourNo - b.hourNo || a.lineName.localeCompare(b.lineName)),
        totalZoneDropUnits,
      };
    });
  }, [visibleZones, accessibleLines, db, selectedDate, selectedShiftId, hourSlots, includePending]);

  const matrixByZone = useMemo(() => {
    if (selectedZoneId === 'ALL') return allZonesMatrix;
    return allZonesMatrix.filter((zm) => zm.zone.id === selectedZoneId);
  }, [allZonesMatrix, selectedZoneId]);

  // Combined Grand Plant Summary across ALL visible zones:
  // Sums each zone's exact carry-in & revised target so Zone 1 + Zone 2 + Zone 3 always equals Total!
  const grandSummary = useMemo(() => {
    const hourlyRollup = hourSlots.map((slot, idx) => {
      const baseTarget = round3(
        allZonesMatrix.reduce((s, zm) => s + (zm.hourlyTotals[idx]?.target ?? 0), 0),
      );
      const carryIn = round3(
        allZonesMatrix.reduce((s, zm) => s + (zm.hourlyTotals[idx]?.carryIn ?? 0), 0),
      );
      const revisedTarget = round3(baseTarget + carryIn);
      const actual = round3(
        allZonesMatrix.reduce((s, zm) => s + (zm.hourlyTotals[idx]?.actual ?? 0), 0),
      );
      const hasEntry = allZonesMatrix.some((zm) => zm.hourlyTotals[idx]?.hasEntry);
      const allZonesEntered = allZonesMatrix.every((zm) => zm.hourlyTotals[idx]?.hasEntry);
      const dropCount = allZonesMatrix.reduce(
        (s, zm) => s + (zm.hourlyTotals[idx]?.dropCount ?? 0),
        0,
      );
      const carryOut = round3(
        allZonesMatrix.reduce((s, zm) => s + (zm.hourlyTotals[idx]?.carryOut ?? 0), 0),
      );

      // Sum balance strictly over zones that entered this hour (equals actual - revisedTarget when all zones enter)
      const balance = hasEntry
        ? round3(
            allZonesMatrix.reduce(
              (s, zm) => s + (zm.hourlyTotals[idx]?.balance ?? 0),
              0,
            ),
          )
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
        allZonesEntered,
        balance,
        carryOut,
        dropCount,
      };
    });

    const totalBaseTarget = round3(allZonesMatrix.reduce((s, zm) => s + zm.zoneTotalTarget, 0));
    const totalActual = round3(allZonesMatrix.reduce((s, zm) => s + zm.zoneTotalActual, 0));
    const totalVariance = round3(totalActual - totalBaseTarget);
    const overallAchPct = totalBaseTarget > 0 ? round2((totalActual / totalBaseTarget) * 100) : 0;
    const totalDrops = allZonesMatrix.reduce((s, zm) => s + zm.dropItems.length, 0);
    const totalDropUnits = round3(allZonesMatrix.reduce((s, zm) => s + zm.totalZoneDropUnits, 0));
    const activeCarryForward = round3(
      allZonesMatrix.reduce((s, zm) => s + zm.zoneActiveCarryForward, 0),
    );
    const nextPendingHour = hourlyRollup.find((h) => !h.allZonesEntered && h.baseTarget > 0) || null;
    const lastActiveHour = [...hourlyRollup].reverse().find((h) => h.hasEntry) || null;

    return {
      hourlyRollup,
      totalBaseTarget,
      totalActual,
      totalVariance,
      overallAchPct,
      totalDrops,
      totalDropUnits,
      activeCarryForward,
      nextPendingHour,
      lastActiveHour,
    };
  }, [allZonesMatrix, hourSlots]);

  if (!currentUser || matrixByZone.length === 0) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-900 text-white">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-navy-900">
              Zone-wise Hourly Subtotals &amp; Drop Reasons
            </h3>
            <p className="text-xs text-slate-500">
              Hourly subtotal per zone with exact root-cause reasons whenever production drops below target
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setIncludePending(false)}
              className={cn(
                'rounded-md px-2.5 py-1 font-semibold transition-colors',
                !includePending ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              Approved Official
            </button>
            <button
              type="button"
              onClick={() => setIncludePending(true)}
              className={cn(
                'rounded-md px-2.5 py-1 font-semibold transition-colors',
                includePending ? 'bg-amber-500 text-white' : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              + Include Pending
            </button>
          </div>
        </div>
      </div>

      {/* Mobile & Desktop Zone Switcher Pills */}
      {visibleZones.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          <button
            type="button"
            onClick={() => setSelectedZoneId('ALL')}
            className={cn(
              'shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition-colors',
              selectedZoneId === 'ALL'
                ? 'bg-navy-900 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300',
            )}
          >
            All Zones ({visibleZones.length})
          </button>
          {visibleZones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setSelectedZoneId(z.id)}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition-colors',
                selectedZoneId === z.id
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300',
              )}
            >
              {z.zoneCode}
            </button>
          ))}
        </div>
      )}

      {/* ====================================================================
          OFFICIAL ALL ZONES GRAND SUMMARY + HOURLY DROP CARRY-FORWARD
         ==================================================================== */}
      {selectedZoneId === 'ALL' && allZonesMatrix.length > 1 && (
        <div className="card overflow-hidden border-navy-900/20 shadow-elevated">
          {/* Official Corporate Executive Banner */}
          <div
            className="px-5 py-4 sm:px-6 sm:py-5 text-white relative overflow-hidden"
            style={{
              background:
                'linear-gradient(135deg, #061224 0%, #0B1F3A 55%, #12315A 100%)',
            }}
          >
            <div className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-[#8B0000] via-[#F59E0B] to-[#C8102E]" />

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-white/10">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded bg-amber-400/20 border border-amber-300/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300">
                    All Zones Summary
                  </span>
                  <span className="text-[11px] font-semibold text-slate-300">
                    {allZonesMatrix.map((z) => z.zone.zoneCode).join(' + ')} • {accessibleLines.length} Lines
                  </span>
                </div>
                <h4 className="mt-1 text-base sm:text-lg font-extrabold tracking-tight text-white">
                  Plant Total Production vs Target
                </h4>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border',
                    grandSummary.activeCarryForward > 0
                      ? 'bg-amber-500/20 border-amber-300/50 text-amber-200'
                      : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
                  )}
                >
                  {grandSummary.activeCarryForward > 0 ? (
                    <>
                      <TrendingDown className="h-3.5 w-3.5" />
                      Carry-Forward: +{formatNumber(grandSummary.activeCarryForward)}
                    </>
                  ) : (
                    <>
                      <TrendingUp className="h-3.5 w-3.5" />
                      {grandSummary.totalActual > 0 ? 'On Target / No Carry-Over' : 'Awaiting Entries'}
                    </>
                  )}
                </span>
              </div>
            </div>

            {/* 4 Executive KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4">
              <div className="rounded-xl bg-white/[0.07] border border-white/10 p-3 sm:p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  Total Target (3 Zones)
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                  {formatNumber(grandSummary.totalBaseTarget)}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {hourSlots.length} hr schedule{hourSlots.some((s) => s.label.startsWith('OT')) ? ' (incl. OT)' : ''}
                </p>
              </div>

              <div className="rounded-xl bg-white/[0.07] border border-white/10 p-3 sm:p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  Total Actual ({includePending ? 'incl. Pending' : 'Official'})
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-extrabold text-emerald-300 tabular-nums">
                  {formatNumber(grandSummary.totalActual)}
                </p>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-300 transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, grandSummary.overallAchPct))}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.07] border border-white/10 p-3 sm:p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  Variance (Actual − Target)
                </p>
                <p
                  className={cn(
                    'mt-1 text-xl sm:text-2xl font-extrabold tabular-nums',
                    grandSummary.totalVariance < 0
                      ? 'text-rose-300'
                      : grandSummary.totalVariance > 0
                        ? 'text-emerald-300'
                        : 'text-white',
                  )}
                >
                  {grandSummary.totalVariance > 0
                    ? `+${formatNumber(grandSummary.totalVariance)}`
                    : formatNumber(grandSummary.totalVariance)}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {grandSummary.totalDrops} drop record{grandSummary.totalDrops === 1 ? '' : 's'}
                </p>
              </div>

              <div className="rounded-xl bg-white/[0.07] border border-white/10 p-3 sm:p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  Achievement %
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-extrabold text-amber-300 tabular-nums">
                  {formatPercent(grandSummary.overallAchPct)}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {grandSummary.totalBaseTarget > 0
                    ? `${formatNumber(Math.max(0, grandSummary.totalBaseTarget - grandSummary.totalActual))} remaining`
                    : 'No targets set'}
                </p>
              </div>
            </div>
          </div>

          {/* Automatic Drop Carry-Forward Callout Strip */}
          {grandSummary.activeCarryForward > 0 && grandSummary.nextPendingHour && (
            <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
              <div className="flex items-start sm:items-center gap-2 text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <strong>Auto Drop Carry-Forward:</strong>{' '}
                  <strong className="text-rose-700 tabular-nums">
                    +{formatNumber(grandSummary.activeCarryForward)} units
                  </strong>{' '}
                  shortfall from{' '}
                  <strong>{grandSummary.lastActiveHour?.label || 'previous hour'}</strong> added to{' '}
                  <strong>{grandSummary.nextPendingHour.label}</strong> target.
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-amber-300 px-2.5 py-1 font-bold text-navy-900 tabular-nums shrink-0 self-start sm:self-auto">
                <span>Base {formatNumber(grandSummary.nextPendingHour.baseTarget)}</span>
                <ArrowRight className="h-3 w-3 text-amber-600" />
                <span className="text-amber-700">+{formatNumber(grandSummary.nextPendingHour.carryIn)}</span>
                <ArrowRight className="h-3 w-3 text-amber-600" />
                <span>
                  {grandSummary.nextPendingHour.label} Revised:{' '}
                  {formatNumber(grandSummary.nextPendingHour.revisedTarget)}
                </span>
              </div>
            </div>
          )}

          {/* Zone-by-Zone Quick Comparison Strip */}
          <div className="p-4 sm:px-5 sm:pt-4 sm:pb-3 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50/70 border-b border-slate-200">
            {allZonesMatrix.map((zm) => (
              <button
                key={zm.zone.id}
                type="button"
                onClick={() => setSelectedZoneId(zm.zone.id)}
                className="text-left rounded-xl border border-slate-200 bg-white p-3 hover:border-navy-700 hover:shadow-sm transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-navy-900">
                    {zm.zone.zoneCode}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums',
                      zm.zoneAchPct >= 100
                        ? 'bg-emerald-50 text-emerald-700'
                        : zm.zoneTotalActual > 0
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-slate-100 text-slate-600',
                    )}
                  >
                    {formatPercent(zm.zoneAchPct)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-extrabold text-navy-900 tabular-nums">
                  {formatNumber(zm.zoneTotalActual)}{' '}
                  <span className="text-xs font-medium text-slate-400">
                    / {formatNumber(zm.zoneTotalTarget)}
                  </span>
                </p>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full',
                      zm.zoneAchPct >= 100 ? 'bg-emerald-500' : 'bg-navy-700',
                    )}
                    style={{ width: `${Math.min(100, Math.max(0, zm.zoneAchPct))}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] tabular-nums">
                  <span className="text-slate-500">{zm.lineRows.length} lines</span>
                  <span
                    className={cn(
                      'font-bold',
                      zm.zoneVariance < 0
                        ? 'text-rose-600'
                        : zm.zoneVariance > 0
                          ? 'text-emerald-600'
                          : 'text-slate-400',
                    )}
                  >
                    {zm.zoneVariance > 0 ? `+${formatNumber(zm.zoneVariance)}` : formatNumber(zm.zoneVariance)}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Mobile Hourly Carry-Forward Strip */}
          <div className="md:hidden p-4 space-y-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Combined Hourly Rollup (Drop auto-added to next hour)
            </p>
            <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1">
              {grandSummary.hourlyRollup.map((h) => (
                <div
                  key={h.hourNo}
                  className={cn(
                    'shrink-0 min-w-[108px] rounded-xl border p-2.5 tabular-nums',
                    h.carryIn > 0
                      ? 'border-amber-300 bg-amber-50/70'
                      : h.balance !== null && h.balance >= 0
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : 'border-slate-200 bg-white',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className={cn('text-[11px] font-extrabold', h.isOt ? 'text-amber-700' : 'text-navy-900')}>
                      {h.label}
                    </span>
                    {h.carryIn > 0 && (
                      <span className="rounded bg-amber-500 px-1 py-0 text-[9px] font-bold text-white">
                        +{formatNumber(h.carryIn)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-extrabold text-navy-900">
                    {h.hasEntry ? formatNumber(h.actual) : '—'}{' '}
                    <span className="text-[10px] font-semibold text-slate-500">
                      / {formatNumber(h.revisedTarget)}
                    </span>
                  </p>
                  <p className="text-[9px] text-slate-500 mt-0.5">
                    Base: {formatNumber(h.baseTarget)}
                  </p>
                  {h.balance !== null ? (
                    <p
                      className={cn(
                        'text-[10px] font-bold mt-0.5',
                        h.balance < 0 ? 'text-rose-600' : 'text-emerald-700',
                      )}
                    >
                      {h.balance < 0
                        ? `Drop ${formatNumber(h.balance)} → next`
                        : h.balance > 0
                          ? `+${formatNumber(h.balance)} Ahead`
                          : 'Recovered ✓'}
                    </p>
                  ) : (
                    <p className="text-[9px] font-semibold text-slate-400 mt-0.5">Pending entry</p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Desktop Official Combined Hourly Table with Carry-Forward Rows */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className="table-th sticky left-0 z-10 bg-slate-50 min-w-[180px]">
                    All Zones Breakdown
                  </th>
                  {grandSummary.hourlyRollup.map((h) => (
                    <th
                      key={h.hourNo}
                      className={cn(
                        'table-th text-right min-w-[82px]',
                        h.isOt && 'bg-amber-50 text-amber-800',
                      )}
                    >
                      {h.label}
                    </th>
                  ))}
                  <th className="table-th text-right bg-slate-100 text-navy-900 min-w-[96px]">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {allZonesMatrix.map((zm) => (
                  <tr key={zm.zone.id} className="hover:bg-slate-50/70">
                    <td className="table-td sticky left-0 bg-white font-semibold text-navy-900">
                      <button
                        type="button"
                        onClick={() => setSelectedZoneId(zm.zone.id)}
                        className="hover:underline text-left flex items-center gap-2"
                      >
                        <span className="font-mono text-[10px] bg-slate-100 px-1.5 py-0.5 rounded">
                          {zm.zone.zoneCode}
                        </span>
                        <span>{zm.zone.name.split('(')[0].trim()}</span>
                      </button>
                    </td>
                    {zm.hourlyTotals.map((ht) => (
                      <td
                        key={ht.hourNo}
                        className={cn(
                          'table-td text-right tabular-nums align-top py-2.5',
                          ht.carryIn > 0 && 'bg-amber-50/40',
                        )}
                      >
                        <span
                          className={cn(
                            'text-xs font-extrabold',
                            ht.hasEntry ? 'text-navy-900' : 'text-slate-400',
                          )}
                        >
                          {ht.hasEntry ? formatNumber(ht.actual) : '—'}
                        </span>
                        <span
                          className={cn(
                            'block text-[10px] font-bold',
                            ht.carryIn > 0 ? 'text-amber-700' : 'text-slate-400',
                          )}
                        >
                          /{formatNumber(ht.revisedTarget)}
                        </span>
                        {ht.carryIn > 0 && (
                          <span className="mt-0.5 inline-block rounded bg-amber-100 px-1 py-0 text-[9px] font-semibold text-amber-800 whitespace-nowrap">
                            {formatNumber(ht.target)}+{formatNumber(ht.carryIn)}
                          </span>
                        )}
                        {ht.balance !== null && (
                          <span
                            className={cn(
                              'mt-0.5 block text-[9px] font-bold whitespace-nowrap',
                              ht.balance < 0 ? 'text-rose-600' : 'text-emerald-600',
                            )}
                          >
                            {ht.balance < 0
                              ? `${formatNumber(ht.balance)} → nxt`
                              : ht.balance > 0
                                ? `+${formatNumber(ht.balance)} ✓`
                                : '0 ✓'}
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="table-td text-right bg-slate-50 font-bold tabular-nums text-navy-900">
                      {formatNumber(zm.zoneTotalActual)}
                      <span className="block text-[9px] font-medium text-slate-500">
                        /{formatNumber(zm.zoneTotalTarget)}
                      </span>
                    </td>
                  </tr>
                ))}

                {/* Combined Total Actual */}
                <tr className="bg-emerald-50/70 border-t-2 border-navy-900/15 font-bold">
                  <td className="table-td sticky left-0 bg-emerald-50 text-emerald-900 uppercase text-[11px] tracking-wider">
                    Total Actual (All 3)
                  </td>
                  {grandSummary.hourlyRollup.map((h) => (
                    <td key={h.hourNo} className="table-td text-right tabular-nums text-emerald-900">
                      {h.hasEntry ? formatNumber(h.actual) : '—'}
                    </td>
                  ))}
                  <td className="table-td text-right bg-emerald-100/70 tabular-nums text-emerald-950 font-extrabold">
                    {formatNumber(grandSummary.totalActual)}
                  </td>
                </tr>

                {/* Base Target */}
                <tr className="bg-slate-50/60">
                  <td className="table-td sticky left-0 bg-slate-50 font-medium text-slate-600">
                    Base Hourly Target
                  </td>
                  {grandSummary.hourlyRollup.map((h) => (
                    <td key={h.hourNo} className="table-td text-right tabular-nums text-slate-600">
                      {formatNumber(h.baseTarget)}
                    </td>
                  ))}
                  <td className="table-td text-right bg-slate-100 tabular-nums font-semibold text-slate-700">
                    {formatNumber(grandSummary.totalBaseTarget)}
                  </td>
                </tr>

                {/* Carry-In Drop from Previous Hour */}
                <tr className="bg-amber-50/50">
                  <td className="table-td sticky left-0 bg-amber-50 font-semibold text-amber-800">
                    + Carry-In Drop (Prev Hr)
                  </td>
                  {grandSummary.hourlyRollup.map((h) => (
                    <td
                      key={h.hourNo}
                      className={cn(
                        'table-td text-right tabular-nums font-bold',
                        h.carryIn > 0 ? 'text-amber-700' : 'text-slate-300',
                      )}
                    >
                      {h.carryIn > 0 ? `+${formatNumber(h.carryIn)}` : '0'}
                    </td>
                  ))}
                  <td className="table-td text-right bg-amber-100/60 tabular-nums font-bold text-amber-800">
                    {grandSummary.activeCarryForward > 0
                      ? `+${formatNumber(grandSummary.activeCarryForward)}`
                      : '0'}
                  </td>
                </tr>

                {/* Revised Effective Target (Base + Carry-In) */}
                <tr className="bg-navy-900 text-white font-bold">
                  <td className="px-4 py-2.5 sticky left-0 bg-navy-900 text-[11px] uppercase tracking-wider border-b border-navy-800 whitespace-nowrap">
                    Revised Target (To Hit)
                  </td>
                  {grandSummary.hourlyRollup.map((h) => (
                    <td
                      key={h.hourNo}
                      className={cn(
                        'px-4 py-2.5 text-right tabular-nums border-b border-navy-800 whitespace-nowrap',
                        h.carryIn > 0 ? 'text-amber-300' : 'text-white',
                      )}
                    >
                      {formatNumber(h.revisedTarget)}
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right bg-navy-950 tabular-nums border-b border-navy-800 whitespace-nowrap text-amber-200">
                    {formatNumber(grandSummary.totalBaseTarget)}
                  </td>
                </tr>

                {/* Net Balance / Carry-Out */}
                <tr className="bg-white">
                  <td className="table-td sticky left-0 bg-white font-semibold text-navy-900">
                    Hour Balance / Carry-Out
                  </td>
                  {grandSummary.hourlyRollup.map((h) => (
                    <td key={h.hourNo} className="table-td text-right tabular-nums font-bold">
                      {h.balance === null ? (
                        <span className="text-[10px] font-medium text-slate-400">Pending</span>
                      ) : h.balance < 0 ? (
                        <span className="text-rose-600">{formatNumber(h.balance)}</span>
                      ) : h.balance > 0 ? (
                        <span className="text-emerald-600">+{formatNumber(h.balance)}</span>
                      ) : (
                        <span className="text-emerald-600">0 ✓</span>
                      )}
                    </td>
                  ))}
                  <td
                    className={cn(
                      'table-td text-right bg-slate-50 tabular-nums font-extrabold',
                      grandSummary.totalVariance < 0
                        ? 'text-rose-600'
                        : grandSummary.totalVariance > 0
                          ? 'text-emerald-600'
                          : 'text-slate-600',
                    )}
                  >
                    {grandSummary.totalVariance > 0
                      ? `+${formatNumber(grandSummary.totalVariance)}`
                      : formatNumber(grandSummary.totalVariance)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {matrixByZone.map((zm) => {
        const activeHourFilter = hourFilterByZone[zm.zone.id] ?? null;
        const filteredDrops = activeHourFilter
          ? zm.dropItems.filter((d) => d.hourNo === activeHourFilter)
          : zm.dropItems;

        return (
          <div key={zm.zone.id} className="card overflow-hidden">
            {/* Zone Header Banner */}
            <div className="px-5 py-3.5 bg-navy-900 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold bg-white/15 px-2 py-0.5 rounded">
                    {zm.zone.zoneCode}
                  </span>
                  <h4 className="text-sm font-bold">{zm.zone.name}</h4>
                  {zm.dropItems.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 px-2 py-0.5 text-[10px] font-bold text-white">
                      <AlertTriangle className="h-3 w-3" />
                      {zm.dropItems.length} Drop{zm.dropItems.length > 1 ? 's' : ''} (-{formatNumber(zm.totalZoneDropUnits)})
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Zone In-charge:{' '}
                  <span className="font-semibold text-white">
                    {zm.incharge ? `${zm.incharge.fullName} (${zm.incharge.userCode})` : 'Unassigned'}
                  </span>{' '}
                  • {zm.lineRows.length} Line(s)
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-300">Zone Subtotal</p>
                  <p className="text-base font-bold tabular-nums">
                    {formatNumber(zm.zoneTotalActual)}{' '}
                    <span className="text-xs font-normal text-slate-300">
                      / {formatNumber(zm.zoneTotalTarget)}
                    </span>
                  </p>
                </div>
                <div className="rounded-lg bg-white/10 px-3 py-1.5 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-slate-300">Ach %</p>
                  <p className="text-sm font-bold tabular-nums">{formatPercent(zm.zoneAchPct)}</p>
                </div>
              </div>
            </div>

            {/* Mobile Compact Zone Subtotal Cards */}
            <div className="md:hidden p-4 space-y-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Hourly Zone Subtotals (tap a drop to filter reason)
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1.5 -mx-1 px-1">
                  {zm.hourlyTotals.map((ht) => (
                    <button
                      key={ht.hourNo}
                      type="button"
                      onClick={() => {
                        if (ht.dropCount > 0) {
                          setHourFilterByZone((prev) => ({
                            ...prev,
                            [zm.zone.id]: prev[zm.zone.id] === ht.hourNo ? null : ht.hourNo,
                          }));
                        }
                      }}
                      className={cn(
                        'shrink-0 min-w-[78px] rounded-xl border px-3 py-2 text-center tabular-nums transition-colors',
                        ht.dropCount > 0
                          ? activeHourFilter === ht.hourNo
                            ? 'border-rose-600 bg-rose-600 text-white'
                            : 'border-rose-200 bg-rose-50 text-rose-800'
                          : 'border-slate-200 bg-slate-50 text-navy-900',
                      )}
                    >
                      <p className="text-[10px] font-bold opacity-75">{ht.label}</p>
                      <p className="text-sm font-extrabold">{formatNumber(ht.actual)}</p>
                      <p className="text-[10px] opacity-70">/{formatNumber(ht.target)}</p>
                      {ht.dropCount > 0 && (
                        <span
                          className={cn(
                            'mt-0.5 inline-block rounded px-1 text-[9px] font-bold',
                            activeHourFilter === ht.hourNo
                              ? 'bg-white/25 text-white'
                              : 'bg-rose-600 text-white',
                          )}
                        >
                          -{formatNumber(ht.totalDropQty)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {zm.lineRows.map((row) => (
                  <button
                    key={row.line.id}
                    type="button"
                    onClick={() => onOpenLine?.(row.line.id)}
                    className="w-full text-left px-3.5 py-2.5 bg-white active:bg-slate-50 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-bold text-navy-900">{row.line.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatNumber(row.totalActual)} / {formatNumber(row.totalTarget)} units
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-xs font-bold text-navy-900">{formatPercent(row.achPct)}</p>
                      <p
                        className={cn(
                          'text-[10px] font-semibold',
                          row.variance < 0
                            ? 'text-rose-600'
                            : row.variance > 0
                              ? 'text-emerald-600'
                              : 'text-slate-400',
                        )}
                      >
                        {row.variance > 0 ? `+${formatNumber(row.variance)}` : formatNumber(row.variance)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Hourly Matrix Table (Tablet / Desktop / TV Wallboard) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="table-th sticky left-0 z-10 bg-slate-50">Production Line</th>
                    {hourSlots.map((slot) => {
                      const isOt = slot.label.startsWith('OT');
                      return (
                        <th
                          key={slot.hourNo}
                          className={cn(
                            'table-th text-center px-2.5',
                            isOt && 'bg-amber-50 text-amber-800',
                          )}
                        >
                          <div>{slot.label}</div>
                          <div className={cn('text-[10px] font-normal', isOt ? 'text-amber-600' : 'text-slate-400')}>
                            {slot.startTime}
                          </div>
                        </th>
                      );
                    })}
                    <th className="table-th text-right">Target</th>
                    <th className="table-th text-right">Actual</th>
                    <th className="table-th text-right">Var</th>
                    <th className="table-th text-right">Ach %</th>
                  </tr>
                </thead>
                <tbody>
                  {zm.lineRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={hourSlots.length + 5}
                        className="py-8 text-center text-slate-400"
                      >
                        No production lines assigned to this zone yet.
                      </td>
                    </tr>
                  ) : (
                    zm.lineRows.map((row) => (
                      <tr
                        key={row.line.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td
                          onClick={() => onOpenLine?.(row.line.id)}
                          className={cn(
                            'table-td sticky left-0 bg-white font-semibold text-navy-900 border-r border-slate-100',
                            onOpenLine && 'cursor-pointer hover:text-brand-blue',
                          )}
                        >
                          {row.line.name}
                          <span className="block text-[10px] font-mono font-normal text-slate-400">
                            {row.line.lineCode}
                          </span>
                        </td>
                        {row.cells.map((cell) => {
                          const cellBg = cell.hasDrop
                            ? 'bg-rose-50 text-rose-700 cursor-pointer hover:bg-rose-100/80'
                            : cell.status === 'APPROVED'
                              ? 'bg-emerald-50/50 text-emerald-800'
                              : cell.isPendingOnly
                                ? 'bg-amber-50 text-amber-800'
                                : 'text-slate-400';

                          return (
                            <td
                              key={cell.hourNo}
                              onClick={() => {
                                if (cell.hasDrop) {
                                  setHourFilterByZone((prev) => ({
                                    ...prev,
                                    [zm.zone.id]: prev[zm.zone.id] === cell.hourNo ? null : cell.hourNo,
                                  }));
                                }
                              }}
                              className={cn(
                                'px-2 py-2.5 text-center border-b border-slate-100 tabular-nums whitespace-nowrap transition-colors',
                                cellBg,
                              )}
                              title={
                                cell.hasDrop
                                  ? `Drop recorded in ${row.line.name} H${cell.hourNo} — click to filter exact reason below`
                                  : `${row.line.name} H${cell.hourNo}: ${cell.status}`
                              }
                            >
                              {cell.countedQty !== null ? (
                                <div>
                                  <span className="font-bold">{formatNumber(cell.countedQty)}</span>
                                  <span className="block text-[10px] opacity-70">
                                    /{formatNumber(cell.targetQty)}
                                  </span>
                                </div>
                              ) : (
                                <div>
                                  <span className="text-[11px] font-medium">
                                    {cell.status === 'PENDING_APPROVAL' || cell.status === 'RESUBMITTED'
                                      ? 'PEND'
                                      : cell.status === 'REJECTED'
                                        ? 'REJ'
                                        : '—'}
                                  </span>
                                  <span className="block text-[10px] text-slate-400">
                                    /{formatNumber(cell.targetQty)}
                                  </span>
                                </div>
                              )}
                            </td>
                          );
                        })}
                        <td className="table-td text-right font-semibold text-slate-600 tabular-nums">
                          {formatNumber(row.totalTarget)}
                        </td>
                        <td className="table-td text-right font-bold text-navy-900 tabular-nums">
                          {formatNumber(row.totalActual)}
                        </td>
                        <td
                          className={cn(
                            'table-td text-right font-semibold tabular-nums',
                            row.variance < 0 ? 'text-rose-600' : row.variance > 0 ? 'text-emerald-600' : 'text-slate-500',
                          )}
                        >
                          {row.variance > 0 ? `+${formatNumber(row.variance)}` : formatNumber(row.variance)}
                        </td>
                        <td className="table-td text-right font-bold text-navy-900 tabular-nums">
                          {formatPercent(row.achPct)}
                        </td>
                      </tr>
                    ))
                  )}

                  {/* Bold Pinned Zone Subtotal Row */}
                  <tr className="bg-navy-100/95 border-t-2 border-navy-900/20 font-bold text-navy-900">
                    <td className="px-4 py-3 sticky left-0 bg-navy-100 border-r border-navy-200 whitespace-nowrap">
                      <span className="text-[11px] uppercase tracking-wider">Zone Subtotal</span>
                    </td>
                    {zm.hourlyTotals.map((ht) => (
                      <td
                        key={ht.hourNo}
                        onClick={() => {
                          if (ht.dropCount > 0) {
                            setHourFilterByZone((prev) => ({
                              ...prev,
                              [zm.zone.id]: prev[zm.zone.id] === ht.hourNo ? null : ht.hourNo,
                            }));
                          }
                        }}
                        className={cn(
                          'px-2 py-3 text-center tabular-nums whitespace-nowrap',
                          ht.dropCount > 0 && 'cursor-pointer hover:bg-rose-100/70',
                        )}
                      >
                        <span className="text-sm font-extrabold text-navy-900">
                          {formatNumber(ht.actual)}
                        </span>
                        <span className="block text-[10px] font-semibold text-slate-600">
                          /{formatNumber(ht.target)}
                        </span>
                        {ht.dropCount > 0 && (
                          <span className="inline-block mt-0.5 rounded bg-rose-600 px-1 py-0 text-[9px] font-bold text-white">
                            -{formatNumber(ht.totalDropQty)} drop
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right tabular-nums text-navy-900">
                      {formatNumber(zm.zoneTotalTarget)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-sm font-extrabold text-navy-900">
                      {formatNumber(zm.zoneTotalActual)}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3 text-right tabular-nums',
                        zm.zoneVariance < 0 ? 'text-rose-700' : zm.zoneVariance > 0 ? 'text-emerald-700' : 'text-navy-900',
                      )}
                    >
                      {zm.zoneVariance > 0
                        ? `+${formatNumber(zm.zoneVariance)}`
                        : formatNumber(zm.zoneVariance)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-navy-900">
                      {formatPercent(zm.zoneAchPct)}
                    </td>
                  </tr>

                  {/* Per-Zone Drop Carry-Forward Rows */}
                  <tr className="bg-amber-50/70 text-[11px] font-semibold text-amber-900">
                    <td className="px-4 py-2 sticky left-0 bg-amber-50 border-r border-amber-200 whitespace-nowrap">
                      + Dropped Pcs (Prev Hr)
                    </td>
                    {zm.hourlyTotals.map((ht) => (
                      <td
                        key={ht.hourNo}
                        className={cn(
                          'px-2 py-2 text-center tabular-nums whitespace-nowrap',
                          ht.carryIn > 0 ? 'text-amber-700 font-bold' : 'text-slate-300',
                        )}
                      >
                        {ht.carryIn > 0 ? `+${formatNumber(ht.carryIn)}` : '0'}
                      </td>
                    ))}
                    <td colSpan={4} className="px-4 py-2 text-right text-[10px] text-amber-800">
                      {zm.zoneActiveCarryForward > 0
                        ? `Carry-Forward Balance: +${formatNumber(zm.zoneActiveCarryForward)} pcs`
                        : 'No pending carry-forward'}
                    </td>
                  </tr>
                  <tr className="bg-navy-900 text-white text-[11px] font-bold">
                    <td className="px-4 py-2 sticky left-0 bg-navy-900 border-r border-navy-800 whitespace-nowrap uppercase tracking-wider">
                      Next Target (Base + Drop)
                    </td>
                    {zm.hourlyTotals.map((ht) => (
                      <td
                        key={ht.hourNo}
                        className={cn(
                          'px-2 py-2 text-center tabular-nums whitespace-nowrap',
                          ht.carryIn > 0 ? 'text-amber-300' : 'text-white',
                        )}
                      >
                        <div>{formatNumber(ht.revisedTarget)}</div>
                        {ht.carryIn > 0 && (
                          <div className="text-[9px] font-normal text-amber-200/90">
                            {formatNumber(ht.target)}+{formatNumber(ht.carryIn)}
                          </div>
                        )}
                      </td>
                    ))}
                    <td colSpan={4} className="px-4 py-2 text-right text-[10px] text-amber-200">
                      Base {formatNumber(zm.zoneTotalTarget)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* EXACT DROP REASONS PANEL */}
            {zm.dropItems.length === 0 ? (
              <div className="px-5 py-3 bg-emerald-50/60 border-t border-emerald-200/70 flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                Zero production drops recorded in {zm.zone.zoneCode} for this shift — all submitted hours met or exceeded target.
              </div>
            ) : (
              <div className="border-t border-rose-200 bg-rose-50/40 px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                    <h5 className="text-xs font-bold uppercase tracking-wider text-rose-800">
                      Exact Production Drop Reasons — {zm.zone.zoneCode}
                      {activeHourFilter ? ` (Filtered: H${activeHourFilter})` : ''}
                    </h5>
                  </div>
                  <div className="flex items-center gap-2">
                    {activeHourFilter && (
                      <button
                        type="button"
                        onClick={() =>
                          setHourFilterByZone((prev) => ({ ...prev, [zm.zone.id]: null }))
                        }
                        className="text-xs font-semibold text-navy-700 hover:underline"
                      >
                        Show All Drops ({zm.dropItems.length})
                      </button>
                    )}
                    <span className="text-xs font-bold text-rose-700 tabular-nums">
                      Total Drop: -{formatNumber(zm.totalZoneDropUnits)} units
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                  {filteredDrops.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-xl bg-white border border-rose-200 p-3 flex flex-col gap-1.5 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold text-navy-900">
                            {d.lineName} • {d.hourLabel}
                          </span>
                          <span className="ml-2 text-[11px] text-slate-500">{d.timeRange}</span>
                        </div>
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 tabular-nums whitespace-nowrap">
                          -{formatNumber(d.dropQty)} drop ({formatNumber(d.actualQty)}/{formatNumber(d.targetQty)})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          {d.reasonName}
                        </span>
                        <StatusBadge status={d.status} />
                        <span className="text-[11px] text-slate-400">
                          by {d.supervisorName}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-snug bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                        {d.remarks}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
