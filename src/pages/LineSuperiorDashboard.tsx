import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  Send,
  History,
} from 'lucide-react';
import { AppShell, NavIcons, type NavItem } from '@/components/AppShell';
import { KpiCard, Modal, SectionHeader, StatusBadge } from '@/components/ui';
import { useApp } from '@/context/AppContext';
import {
  getAccessibleLines,
  getHourlySlots,
  submitHourlyProduction,
} from '@/services/dataService';
import type { HourlySlotRow } from '@/types/domain';
import {
  calculateProductionMetrics,
  formatDateTime,
  formatNumber,
  formatPercent,
  formatShortDate,
  formatTime12h,
} from '@/lib/calculations';

export const LineSuperiorDashboard: React.FC = () => {
  const { db, currentUser, selectedDate, selectedShiftId, pushToast, refresh } = useApp();
  const [activeTab, setActiveTab] = useState('entry');
  const assignedLines = useMemo(
    () => (currentUser ? getAccessibleLines(currentUser, db) : []),
    [currentUser, db],
  );
  const [selectedLineId, setSelectedLineId] = useState(assignedLines[0]?.id || '');

  // Inline quick-entry values keyed by hourNo
  const [inlineQty, setInlineQty] = useState<Record<number, string>>({});

  // Entry modal state (used for drop/shortage reason or detailed editing)
  const [activeSlot, setActiveSlot] = useState<HourlySlotRow | null>(null);
  const [actualInput, setActualInput] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [formError, setFormError] = useState('');

  // History modal
  const [historySlot, setHistorySlot] = useState<HourlySlotRow | null>(null);

  const currentLineId = assignedLines.some((l) => l.id === selectedLineId)
    ? selectedLineId
    : assignedLines[0]?.id || '';
  const currentLine = assignedLines.find((l) => l.id === currentLineId);
  const currentShift = db.shifts.find((s) => s.id === selectedShiftId) || db.shifts[0];
  const isViewOnly = currentUser?.accessLevel === 'VIEW_ONLY';

  const slots = useMemo(
    () =>
      currentUser && currentLineId
        ? getHourlySlots(currentUser, selectedDate, currentLineId, selectedShiftId)
        : [],
    [currentUser, selectedDate, currentLineId, selectedShiftId, db],
  );

  const dailyTarget = slots.reduce((s, r) => s + r.targetQty, 0);
  const approvedActual = slots
    .filter((r) => r.status === 'APPROVED')
    .reduce((s, r) => s + (r.actualQty || 0), 0);
  const pendingCount = slots.filter(
    (r) => r.status === 'PENDING_APPROVAL' || r.status === 'RESUBMITTED',
  ).length;
  const rejectedCount = slots.filter((r) => r.status === 'REJECTED').length;

  const myPreviousSubmissions = useMemo(() => {
    const allowedLineIds = new Set(assignedLines.map((l) => l.id));
    return db.hourlyProduction
      .filter((hp) => allowedLineIds.has(hp.lineId))
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
      .slice(0, 60);
  }, [db.hourlyProduction, assignedLines]);

  // Live preview inside modal
  const liveMetrics = useMemo(() => {
    if (!activeSlot || actualInput.trim() === '') return null;
    const val = Number(actualInput);
    if (!Number.isFinite(val) || val < 0) return null;
    return calculateProductionMetrics(activeSlot.targetQty, val);
  }, [activeSlot, actualInput]);

  if (!currentUser) return null;

  const navItems: NavItem[] = [
    { id: 'entry', label: 'Hourly Entry', icon: NavIcons.Targets, badge: rejectedCount },
    { id: 'history', label: 'Previous Submissions', icon: NavIcons.Audit },
  ];

  const openEntryModal = (slot: HourlySlotRow, prefillActual?: string) => {
    setActiveSlot(slot);
    setActualInput(
      prefillActual !== undefined
        ? prefillActual
        : slot.actualQty !== null
          ? String(slot.actualQty)
          : '',
    );
    setReasonId(slot.production?.shortageReasonId || '');
    setRemarks(slot.production?.shortageRemarks || '');
    setFormError('');
  };

  const handleQuickInlineSubmit = (slot: HourlySlotRow) => {
    const raw = (inlineQty[slot.hourNo] ?? '').trim();
    if (raw === '') {
      openEntryModal(slot);
      return;
    }
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 0) {
      pushToast({ type: 'error', title: 'Invalid quantity', description: 'Enter a non-negative number.' });
      return;
    }
    const metrics = calculateProductionMetrics(slot.targetQty, val);
    // If below target (a drop), open modal pre-filled so the compulsory reason & remarks are captured!
    if (metrics.shortageRequired) {
      openEntryModal(slot, raw);
      setFormError(
        `Drop of ${formatNumber(metrics.shortageQty)} units detected (${val}/${slot.targetQty}). Select the exact reason and enter remarks to submit.`,
      );
      return;
    }
    // On or above target: submit instantly right from the table!
    try {
      const rec = submitHourlyProduction(currentUser.id, {
        productionDate: selectedDate,
        lineId: currentLineId,
        shiftId: selectedShiftId,
        hourNo: slot.hourNo,
        actualQty: val,
        shortageReasonId: null,
        shortageRemarks: '',
      });
      setInlineQty((prev) => {
        const next = { ...prev };
        delete next[slot.hourNo];
        return next;
      });
      pushToast({
        type: 'success',
        title: `${slot.hourLabel} Saved — Target Met (Auto-Approved)`,
        description: `${val}/${slot.targetQty} units (${rec.achievementPct}%). No approval or reason required.`,
      });
      refresh();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Submission failed', description: err.message });
    }
  };

  const handleSubmitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSlot) return;
    setFormError('');

    if (actualInput.trim() === '') {
      setFormError('Please enter actual production units (enter 0 only if zero units were produced).');
      return;
    }

    const numericVal = Number(actualInput);
    if (!Number.isFinite(numericVal) || numericVal < 0) {
      setFormError('Actual production must be a valid non-negative number.');
      return;
    }

    const metrics = calculateProductionMetrics(activeSlot.targetQty, numericVal);
    if (metrics.shortageRequired) {
      if (!reasonId) {
        setFormError(
          `Shortage reason is compulsory because actual (${numericVal}) is below target (${activeSlot.targetQty}).`,
        );
        return;
      }
      if (remarks.trim().length < 5) {
        setFormError(
          'Detailed remarks (minimum 5 characters) are compulsory whenever production is below target or zero.',
        );
        return;
      }
    }

    try {
      const rec = submitHourlyProduction(currentUser.id, {
        productionDate: selectedDate,
        lineId: currentLineId,
        shiftId: selectedShiftId,
        hourNo: activeSlot.hourNo,
        actualQty: numericVal,
        shortageReasonId: reasonId || null,
        shortageRemarks: remarks,
      });
      pushToast({
        type: 'success',
        title:
          rec.status === 'APPROVED'
            ? `${activeSlot.hourLabel} Saved — Target Met (Auto-Approved)`
            : rec.status === 'RESUBMITTED'
              ? 'Drop Reason Resubmitted for Approval'
              : 'Drop Reason Submitted for Approval',
        description:
          rec.status === 'APPROVED'
            ? 'No reason or approval needed — counted in official totals immediately.'
            : `${rec.submissionId} sent to Zone In-charge approval queue.`,
      });
      setActiveSlot(null);
      refresh();
    } catch (err: any) {
      setFormError(err.message);
    }
  };

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      navItems={navItems}
      pageTitle={activeTab === 'entry' ? 'Line Superior Production Entry' : 'Previous Submissions'}
      pageSubtitle={
        currentLine
          ? `${currentLine.name} (${currentLine.lineCode}) • Working Hours: ${formatTime12h(
              currentShift.startTime,
            )} – ${formatTime12h(currentShift.endTime)} • Lunch: ${formatTime12h(
              currentShift.breakStart,
            )} – ${formatTime12h(currentShift.breakEnd)}`
          : 'No production lines assigned'
      }
    >
      {activeTab === 'entry' && (
        <div className="space-y-5">
          {isViewOnly && (
            <div className="rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 flex items-center gap-3 text-xs font-semibold text-slate-700">
              <Eye className="h-4 w-4 text-slate-600 shrink-0" />
              Your account is configured as <span className="underline">View Only</span>. You can monitor assigned targets and submission statuses, but editing and submission are disabled.
            </div>
          )}

          {rejectedCount > 0 && !isViewOnly && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-center gap-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              {rejectedCount} submission(s) were rejected by the Production In-charge and require correction &amp; resubmission.
            </div>
          )}

          {/* Locked Specific Assigned Line Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Daily Working Schedule
              </p>
              <p className="text-sm font-bold text-navy-900 mt-0.5">
                {formatTime12h(currentShift.startTime)} – {formatTime12h(currentShift.endTime)} •{' '}
                {currentShift.breakLabel}: {formatTime12h(currentShift.breakStart)} –{' '}
                {formatTime12h(currentShift.breakEnd)}
              </p>
            </div>
            {currentLine && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-navy-200 bg-navy-50 px-3.5 py-2 text-xs font-bold text-navy-900">
                <Lock className="h-3.5 w-3.5 text-navy-700" />
                <span>
                  Assigned Line: {currentLine.name} ({currentLine.lineCode})
                </span>
              </div>
            )}
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="Assigned Daily Target"
              value={formatNumber(dailyTarget)}
              subtext={`${slots.length} production hours scheduled`}
              icon={<Clock className="h-5 w-5" />}
              accent="navy"
            />
            <KpiCard
              label="Approved Output"
              value={formatNumber(approvedActual)}
              subtext="Official verified total"
              icon={<CheckCircle2 className="h-5 w-5" />}
              accent="green"
            />
            <KpiCard
              label="Remaining Target"
              value={formatNumber(Math.max(0, dailyTarget - approvedActual))}
              subtext="Based on approved hours"
              icon={<Send className="h-5 w-5" />}
              accent="slate"
            />
            <KpiCard
              label="Pending / Rejected"
              value={`${pendingCount} / ${rejectedCount}`}
              subtext="Awaiting review / needs action"
              icon={<AlertTriangle className="h-5 w-5" />}
              accent={rejectedCount > 0 ? 'red' : 'amber'}
            />
          </div>

          {/* Hourly Entry Grid Table */}
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-navy-900">
                  Hourly Target &amp; Production Entry — {currentLine?.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Unentered hours display <span className="font-semibold">NOT SUBMITTED</span> (never treated as zero).
                </p>
              </div>
            </div>
            {/* Mobile & Tablet Touch-Friendly Entry Cards */}
            <div className="lg:hidden divide-y divide-slate-200">
              {slots.map((slot) => {
                const locked = slot.status === 'APPROVED';
                const reasonName = slot.production?.shortageReasonId
                  ? db.shortageReasons.find((r) => r.id === slot.production!.shortageReasonId)?.name
                  : null;
                return (
                  <div
                    key={slot.hourNo}
                    className={`p-4 space-y-3 ${
                      slot.status === 'REJECTED'
                        ? 'bg-rose-50/50'
                        : slot.hourLabel.startsWith('OT')
                          ? 'bg-amber-50/45'
                          : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-bold text-navy-900 inline-flex items-center gap-1.5">
                          {slot.hourLabel}
                          {slot.hourLabel.startsWith('OT') && (
                            <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                              Overtime
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                        </p>
                      </div>
                      <StatusBadge status={slot.status} locked={locked} />
                    </div>

                    <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 text-center">
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Target</p>
                        <p className="text-sm font-bold text-navy-900 tabular-nums">{formatNumber(slot.targetQty)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Drop</p>
                        <p className="text-sm font-bold text-rose-600 tabular-nums">
                          {slot.shortageQty > 0 ? `-${formatNumber(slot.shortageQty)}` : '0'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Excess</p>
                        <p className="text-sm font-bold text-emerald-600 tabular-nums">
                          {slot.excessQty > 0 ? `+${formatNumber(slot.excessQty)}` : '0'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Ach %</p>
                        <p className="text-sm font-bold text-navy-900 tabular-nums">
                          {formatPercent(slot.achievementPct)}
                        </p>
                      </div>
                    </div>

                    {slot.status === 'REJECTED' && slot.production?.rejectionReason && (
                      <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                        Rejected: {slot.production.rejectionReason}
                      </div>
                    )}
                    {reasonName && slot.status !== 'REJECTED' && (
                      <div className="rounded-lg bg-amber-50/70 border border-amber-200/70 px-3 py-2 text-xs text-slate-700">
                        <strong className="text-rose-700">{reasonName}:</strong>{' '}
                        {slot.production?.shortageRemarks}
                      </div>
                    )}

                    {locked ? (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-sm font-bold text-navy-900 tabular-nums">
                          Actual: {formatNumber(slot.actualQty)} units
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <Lock className="h-3.5 w-3.5" />
                          Approved &amp; Locked
                        </span>
                      </div>
                    ) : isViewOnly ? (
                      <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
                        <span>
                          Actual:{' '}
                          <strong className="text-navy-900 tabular-nums">
                            {slot.actualQty === null ? 'Not Entered' : formatNumber(slot.actualQty)}
                          </strong>
                        </span>
                        <span>Read Only</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.001"
                          value={
                            inlineQty[slot.hourNo] !== undefined
                              ? inlineQty[slot.hourNo]
                              : slot.actualQty !== null
                                ? String(slot.actualQty)
                                : ''
                          }
                          onChange={(e) =>
                            setInlineQty((prev) => ({ ...prev, [slot.hourNo]: e.target.value }))
                          }
                          placeholder={`Actual (Target ${slot.targetQty})`}
                          className="input-field min-h-[44px] flex-1 text-base font-bold tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => handleQuickInlineSubmit(slot)}
                          className={`${
                            slot.status === 'REJECTED' ? 'btn-danger' : 'btn-primary'
                          } min-h-[44px] px-4 shrink-0`}
                        >
                          <Send className="h-4 w-4" />
                          {slot.status === 'REJECTED' ? 'Fix' : 'Submit'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="hidden lg:block overflow-x-auto">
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
                    <th className="table-th">Status</th>
                    <th className="table-th">Notes / Feedback</th>
                    <th className="table-th text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {slots.map((slot) => {
                    const locked = slot.status === 'APPROVED';
                    const reasonName = slot.production?.shortageReasonId
                      ? db.shortageReasons.find((r) => r.id === slot.production!.shortageReasonId)?.name
                      : null;
                    return (
                      <tr
                        key={slot.hourNo}
                        className={
                          slot.status === 'REJECTED'
                            ? 'bg-rose-50/40'
                            : 'hover:bg-slate-50/70'
                        }
                      >
                        <td className="table-td">
                          <p className="font-bold text-navy-900 inline-flex items-center gap-1.5">
                            {slot.hourLabel}
                            {slot.hourLabel.startsWith('OT') && (
                              <span className="rounded bg-amber-500 px-1.5 py-0 text-[9px] font-bold uppercase text-white">
                                OT
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-400 tabular-nums">
                            {formatTime12h(slot.startTime)}–{formatTime12h(slot.endTime)}
                          </p>
                        </td>
                        <td className="table-td text-right font-bold text-navy-900 tabular-nums">
                          {formatNumber(slot.targetQty)}
                        </td>
                        <td className="table-td text-right font-bold tabular-nums">
                          {locked || isViewOnly ? (
                            slot.actualQty === null ? (
                              <span className="text-slate-400 font-normal">Not Entered</span>
                            ) : (
                              formatNumber(slot.actualQty)
                            )
                          ) : (
                            <input
                              type="number"
                              min="0"
                              step="0.001"
                              value={
                                inlineQty[slot.hourNo] !== undefined
                                  ? inlineQty[slot.hourNo]
                                  : slot.actualQty !== null
                                    ? String(slot.actualQty)
                                    : ''
                              }
                              onChange={(e) =>
                                setInlineQty((prev) => ({
                                  ...prev,
                                  [slot.hourNo]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleQuickInlineSubmit(slot);
                                }
                              }}
                              placeholder={String(slot.targetQty)}
                              className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm font-bold text-navy-900 tabular-nums focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-700/15"
                              aria-label={`Actual production for ${slot.hourLabel}`}
                            />
                          )}
                        </td>
                        <td className="table-td text-right font-semibold text-rose-600 tabular-nums">
                          {slot.shortageQty > 0 ? formatNumber(slot.shortageQty) : '—'}
                        </td>
                        <td className="table-td text-right font-semibold text-emerald-600 tabular-nums">
                          {slot.excessQty > 0 ? formatNumber(slot.excessQty) : '—'}
                        </td>
                        <td className="table-td text-right font-semibold tabular-nums">
                          {formatPercent(slot.achievementPct)}
                        </td>
                        <td className="table-td text-right text-slate-600 tabular-nums">
                          {formatNumber(slot.cumulativeTarget)}
                        </td>
                        <td className="table-td">
                          <StatusBadge status={slot.status} locked={locked} />
                        </td>
                        <td className="table-td whitespace-normal max-w-[230px]">
                          {slot.status === 'REJECTED' && slot.production?.rejectionReason ? (
                            <p className="text-xs font-semibold text-rose-700 leading-snug">
                              Rejected: {slot.production.rejectionReason}
                            </p>
                          ) : reasonName ? (
                            <p className="text-xs text-slate-600 leading-snug">
                              <strong className="text-rose-700">{reasonName}:</strong>{' '}
                              {slot.production?.shortageRemarks}
                            </p>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="table-td text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {slot.production && (
                              <button
                                type="button"
                                onClick={() => setHistorySlot(slot)}
                                className="btn-secondary px-2 py-1.5 text-xs"
                                title="View revision history"
                              >
                                <History className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {locked ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 px-2">
                                <Lock className="h-3.5 w-3.5" />
                                Locked
                              </span>
                            ) : isViewOnly ? (
                              <span className="text-xs text-slate-400 px-2">Read Only</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleQuickInlineSubmit(slot)}
                                className={
                                  slot.status === 'REJECTED'
                                    ? 'btn-danger px-3 py-1.5 text-xs'
                                    : 'btn-primary px-3 py-1.5 text-xs'
                                }
                              >
                                <Send className="h-3.5 w-3.5" />
                                {slot.status === 'REJECTED'
                                  ? 'Fix & Resubmit'
                                  : slot.status === 'NOT_SUBMITTED'
                                    ? 'Submit'
                                    : 'Update'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-5">
          <SectionHeader
            title="Previous Production Submissions"
            subtitle="All hourly entries across your assigned production lines with approval status and revision count."
          />
          <div className="card overflow-hidden">
            {/* Mobile Previous Submissions Cards */}
            <div className="lg:hidden divide-y divide-slate-200">
              {myPreviousSubmissions.map((hp) => {
                const line = db.productionLines.find((l) => l.id === hp.lineId);
                return (
                  <div key={hp.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-navy-900">
                          {line?.name} • {hp.hourLabel}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400">
                          {hp.submissionId} • v{hp.revisionNumber}
                        </p>
                      </div>
                      <StatusBadge status={hp.status} locked={hp.isLocked} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                      <span>{formatShortDate(hp.productionDate)}</span>
                      <span>
                        <strong className="text-navy-900">{formatNumber(hp.actualQty)}</strong> /{' '}
                        {formatNumber(hp.targetQty)} ({formatPercent(hp.achievementPct)})
                      </span>
                    </div>
                    {(hp.rejectionReason || hp.shortageRemarks) && (
                      <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5">
                        {hp.status === 'REJECTED' ? (
                          <span className="font-semibold text-rose-700">{hp.rejectionReason}</span>
                        ) : (
                          hp.shortageRemarks
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-th">Submission ID</th>
                    <th className="table-th">Date / Hour</th>
                    <th className="table-th">Line</th>
                    <th className="table-th text-right">Target / Actual</th>
                    <th className="table-th text-right">Ach %</th>
                    <th className="table-th">Status</th>
                    <th className="table-th">Submitted At</th>
                    <th className="table-th">Remarks / Rejection</th>
                  </tr>
                </thead>
                <tbody>
                  {myPreviousSubmissions.map((hp) => {
                    const line = db.productionLines.find((l) => l.id === hp.lineId);
                    return (
                      <tr key={hp.id} className="hover:bg-slate-50/70">
                        <td className="table-td font-mono text-xs font-semibold text-navy-900">
                          {hp.submissionId}
                          <span className="ml-1 text-[10px] font-sans text-slate-400">v{hp.revisionNumber}</span>
                        </td>
                        <td className="table-td">
                          {formatShortDate(hp.productionDate)} • {hp.hourLabel}
                        </td>
                        <td className="table-td font-semibold text-navy-900">{line?.name}</td>
                        <td className="table-td text-right tabular-nums">
                          {formatNumber(hp.targetQty)} / <span className="font-bold">{formatNumber(hp.actualQty)}</span>
                        </td>
                        <td className="table-td text-right font-semibold tabular-nums">
                          {formatPercent(hp.achievementPct)}
                        </td>
                        <td className="table-td">
                          <StatusBadge status={hp.status} locked={hp.isLocked} />
                        </td>
                        <td className="table-td text-xs text-slate-500">{formatDateTime(hp.submittedAt)}</td>
                        <td className="table-td text-xs whitespace-normal max-w-xs text-slate-600">
                          {hp.status === 'REJECTED' ? (
                            <span className="font-semibold text-rose-700">{hp.rejectionReason}</span>
                          ) : (
                            hp.shortageRemarks || 'Target met'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Production Entry / Resubmission Modal */}
      <Modal
        open={Boolean(activeSlot)}
        onClose={() => setActiveSlot(null)}
        title={
          activeSlot
            ? `${activeSlot.status === 'REJECTED' ? 'Resubmit' : 'Enter'} Production — ${currentLine?.name} ${activeSlot.hourLabel}`
            : ''
        }
        subtitle={
          activeSlot
            ? `${formatShortDate(activeSlot.productionDate)} • ${formatTime12h(activeSlot.startTime)} – ${formatTime12h(activeSlot.endTime)} • Hourly Target: ${formatNumber(activeSlot.targetQty)} units`
            : ''
        }
        size="md"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setActiveSlot(null)}>
              Cancel
            </button>
            <button type="submit" form="prod-entry-form" className="btn-primary">
              <Send className="h-4 w-4" />
              {liveMetrics?.shortageRequired
                ? activeSlot?.status === 'REJECTED'
                  ? 'Resubmit Drop for Approval'
                  : 'Submit Drop for Approval'
                : 'Submit (Auto-Approve)'}
            </button>
          </>
        }
      >
        {activeSlot && (
          <form id="prod-entry-form" onSubmit={handleSubmitEntry} className="space-y-4">
            {activeSlot.status === 'REJECTED' && activeSlot.production?.rejectionReason && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                <p className="font-bold">In-charge Rejection Feedback:</p>
                <p className="mt-1">{activeSlot.production.rejectionReason}</p>
              </div>
            )}

            {formError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="label-text">Actual Production Units</label>
              <input
                type="number"
                min="0"
                step="0.001"
                required
                autoFocus
                value={actualInput}
                onChange={(e) => {
                  setActualInput(e.target.value);
                  setFormError('');
                }}
                placeholder="Enter exact units produced"
                className="input-field text-xl font-bold tabular-nums"
              />
            </div>

            {/* Live auto-calculation preview */}
            {liveMetrics && (
              <div
                className={`rounded-xl border p-3.5 grid grid-cols-3 gap-3 text-center ${
                  liveMetrics.shortageRequired
                    ? 'border-rose-200 bg-rose-50/70'
                    : 'border-emerald-200 bg-emerald-50/70'
                }`}
              >
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {liveMetrics.shortageRequired ? 'Shortage' : 'Excess'}
                  </p>
                  <p
                    className={`text-lg font-bold tabular-nums ${
                      liveMetrics.shortageRequired ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {liveMetrics.shortageRequired
                      ? `-${formatNumber(liveMetrics.shortageQty)}`
                      : `+${formatNumber(liveMetrics.excessQty)}`}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Achievement</p>
                  <p className="text-lg font-bold text-navy-900 tabular-nums">
                    {formatPercent(liveMetrics.achievementPct)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Approval</p>
                  <p
                    className={`text-xs font-bold mt-1.5 ${
                      liveMetrics.shortageRequired ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {liveMetrics.shortageRequired ? 'REQUIRED (Drop)' : 'NOT NEEDED'}
                  </p>
                </div>
              </div>
            )}

            {liveMetrics && !liveMetrics.shortageRequired ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                Target reached — no shortage reason or approval required. Submitting marks this hour Approved immediately.
              </div>
            ) : (
              <>
                <div>
                  <label className="label-text">
                    Drop / Shortage Reason <span className="text-rose-600">* (Required)</span>
                  </label>
                  <select
                    value={reasonId}
                    onChange={(e) => {
                      setReasonId(e.target.value);
                      setFormError('');
                    }}
                    required={Boolean(liveMetrics?.shortageRequired)}
                    className="input-field"
                  >
                    <option value="">— Select mandatory shortage reason —</option>
                    {db.shortageReasons
                      .filter((r) => r.isActive)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="label-text">
                    Detailed Remarks <span className="text-rose-600">* (Min 5 chars required)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={remarks}
                    onChange={(e) => {
                      setRemarks(e.target.value);
                      setFormError('');
                    }}
                    required={Boolean(liveMetrics?.shortageRequired)}
                    placeholder="Explain exact root cause, affected station/batch, and downtime minutes..."
                    className="input-field"
                  />
                </div>
              </>
            )}
          </form>
        )}
      </Modal>

      {/* Revision History Modal */}
      <Modal
        open={Boolean(historySlot)}
        onClose={() => setHistorySlot(null)}
        title={`Revision Trail — ${historySlot?.production?.submissionId}`}
        size="md"
      >
        {historySlot?.production && (
          <div className="space-y-3">
            {db.productionApprovals
              .filter((pa) => pa.hourlyProductionId === historySlot.production!.id)
              .map((pa) => (
                <div key={pa.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                  <div className="flex justify-between font-bold text-navy-900">
                    <span>
                      {pa.action} (Rev #{pa.revisionNumber})
                    </span>
                    <span className="font-normal text-slate-400">{formatDateTime(pa.createdAt)}</span>
                  </div>
                  <p className="text-slate-600 mt-0.5">
                    {pa.actorName} ({pa.actorRole})
                  </p>
                  {pa.remarks && <p className="text-slate-700 mt-1 italic">"{pa.remarks}"</p>}
                </div>
              ))}
          </div>
        )}
      </Modal>
    </AppShell>
  );
};
