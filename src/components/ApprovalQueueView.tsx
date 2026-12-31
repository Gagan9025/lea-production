import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  History,
  Lock,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  adminOverrideApprovedRecord,
  getAccessibleLines,
  reviewHourlyProduction,
} from '@/services/dataService';
import type { HourlyProduction } from '@/types/domain';
import { formatDateTime, formatNumber, formatPercent, formatShortDate } from '@/lib/calculations';
import { EmptyState, Modal, SectionHeader, StatusBadge } from './ui';

export const ApprovalQueueView: React.FC = () => {
  const { db, currentUser, pushToast, refresh } = useApp();
  const [tab, setTab] = useState<'queue' | 'history'>('queue');
  const [search, setSearch] = useState('');
  const [lineFilter, setLineFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Review modal state
  const [reviewRecord, setReviewRecord] = useState<HourlyProduction | null>(null);
  const [decision, setDecision] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [reviewRemarks, setReviewRemarks] = useState('');

  // History detail modal
  const [detailRecord, setDetailRecord] = useState<HourlyProduction | null>(null);

  // Admin override modal
  const [overrideRecord, setOverrideRecord] = useState<HourlyProduction | null>(null);
  const [overrideQty, setOverrideQty] = useState('');
  const [overrideReasonId, setOverrideReasonId] = useState('');
  const [overrideRemarks, setOverrideRemarks] = useState('');
  const [overrideChangeReason, setOverrideChangeReason] = useState('');

  const lines = useMemo(
    () => (currentUser ? getAccessibleLines(currentUser, db) : []),
    [currentUser, db],
  );
  const lineIds = useMemo(() => new Set(lines.map((l) => l.id)), [lines]);

  const queueRecords = useMemo(() => {
    return db.hourlyProduction
      .filter((hp) => lineIds.has(hp.lineId))
      .filter((hp) => hp.status === 'PENDING_APPROVAL' || hp.status === 'RESUBMITTED')
      .filter((hp) => (lineFilter === 'ALL' ? true : hp.lineId === lineFilter))
      .filter((hp) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        const line = db.productionLines.find((l) => l.id === hp.lineId);
        const sup = db.users.find((u) => u.id === hp.lineSuperiorId);
        return (
          hp.submissionId.toLowerCase().includes(q) ||
          line?.name.toLowerCase().includes(q) ||
          sup?.fullName.toLowerCase().includes(q) ||
          hp.shortageRemarks.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  }, [db, lineIds, lineFilter, search]);

  const historyRecords = useMemo(() => {
    return db.hourlyProduction
      .filter((hp) => lineIds.has(hp.lineId))
      .filter((hp) => (lineFilter === 'ALL' ? true : hp.lineId === lineFilter))
      .filter((hp) => (statusFilter === 'ALL' ? true : hp.status === statusFilter))
      .filter((hp) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        const line = db.productionLines.find((l) => l.id === hp.lineId);
        return hp.submissionId.toLowerCase().includes(q) || line?.name.toLowerCase().includes(q);
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 120);
  }, [db, lineIds, lineFilter, statusFilter, search]);

  if (!currentUser) return null;

  const handleOpenReview = (rec: HourlyProduction, dec: 'APPROVE' | 'REJECT') => {
    setReviewRecord(rec);
    setDecision(dec);
    setReviewRemarks(dec === 'APPROVE' ? 'Verified against floor counter.' : '');
  };

  const handleConfirmReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewRecord) return;
    try {
      reviewHourlyProduction(currentUser.id, reviewRecord.id, decision, reviewRemarks);
      pushToast({
        type: decision === 'APPROVE' ? 'success' : 'warning',
        title: `Submission ${decision === 'APPROVE' ? 'Approved & Locked' : 'Rejected'}`,
        description: `${reviewRecord.submissionId} updated. Line Superior notified.`,
      });
      setReviewRecord(null);
      refresh();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Review failed', description: err.message });
    }
  };

  const handleConfirmOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideRecord) return;
    try {
      adminOverrideApprovedRecord(currentUser.id, overrideRecord.id, {
        actualQty: Number(overrideQty),
        shortageReasonId: overrideReasonId || null,
        shortageRemarks: overrideRemarks,
        reasonForChange: overrideChangeReason,
      });
      pushToast({
        type: 'success',
        title: 'Authorized correction saved',
        description: `Revision history and audit trail updated for ${overrideRecord.submissionId}.`,
      });
      setOverrideRecord(null);
      refresh();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Correction rejected', description: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Drop Reason Approval Queue"
        subtitle="Only production drops (below target) require Zone In-charge approval for the drop reason. On-target entries are auto-approved without reason."
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab('queue')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'queue' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Pending Queue ({queueRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'history' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              All Submissions &amp; History
            </button>
          </div>
        }
      />

      {!currentUser.canApprove && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center gap-3 text-xs font-medium text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
          Your account does not have Approval permission. You can monitor submissions and history in read-only mode.
        </div>
      )}

      {/* Filters */}
      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Submission ID, line, superior, or remarks..."
            className="input-field pl-9"
          />
        </div>
        <select
          value={lineFilter}
          onChange={(e) => setLineFilter(e.target.value)}
          className="input-field sm:w-48"
        >
          <option value="ALL">All Assigned Lines</option>
          {lines.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.lineCode})
            </option>
          ))}
        </select>
        {tab === 'history' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field sm:w-48"
          >
            <option value="ALL">All Statuses</option>
            <option value="APPROVED">Approved</option>
            <option value="PENDING_APPROVAL">Pending Approval</option>
            <option value="RESUBMITTED">Resubmitted</option>
            <option value="REJECTED">Rejected</option>
          </select>
        )}
      </div>

      {/* Pending Queue Table */}
      {tab === 'queue' && (
        <div className="card overflow-hidden">
          {queueRecords.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" />}
              title="Approval queue is clear"
              description="All hourly production submissions for your assigned lines have been reviewed."
            />
          ) : (
            <>
              {/* Mobile / Tablet Touch Approval Cards */}
              <div className="lg:hidden divide-y divide-slate-200">
                {queueRecords.map((rec) => {
                  const line = db.productionLines.find((l) => l.id === rec.lineId);
                  const sup = db.users.find((u) => u.id === rec.lineSuperiorId);
                  const reason = db.shortageReasons.find((r) => r.id === rec.shortageReasonId);
                  return (
                    <div key={rec.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-navy-900">
                            {line?.name} • {rec.hourLabel}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">
                            {rec.submissionId} • Rev #{rec.revisionNumber}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {formatShortDate(rec.productionDate)} • {sup?.fullName}
                          </p>
                        </div>
                        <StatusBadge status={rec.status} />
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-center tabular-nums">
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-slate-400">Target</p>
                          <p className="text-sm font-bold text-navy-900">{formatNumber(rec.targetQty)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-slate-400">Actual</p>
                          <p className="text-sm font-bold text-navy-900">{formatNumber(rec.actualQty)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-slate-400">Drop</p>
                          <p className="text-sm font-bold text-rose-600">
                            {rec.shortageQty > 0 ? `-${formatNumber(rec.shortageQty)}` : '0'}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-3 text-xs">
                        {reason && (
                          <span className="inline-block rounded bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white mb-1">
                            {reason.name}
                          </span>
                        )}
                        <p className="text-slate-700 leading-snug">
                          {rec.shortageRemarks || 'No remarks provided.'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailRecord(rec)}
                          className="btn-secondary min-h-[44px] px-3 text-xs"
                        >
                          <History className="h-4 w-4" />
                        </button>
                        {currentUser.canApprove && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenReview(rec, 'APPROVE')}
                              className="btn-success min-h-[44px] flex-1 text-xs"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenReview(rec, 'REJECT')}
                              className="btn-danger min-h-[44px] flex-1 text-xs"
                            >
                              <XCircle className="h-4 w-4" />
                              Reject
                            </button>
                          </>
                        )}
                      </div>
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
                    <th className="table-th">Superior</th>
                    <th className="table-th text-right">Target / Actual</th>
                    <th className="table-th text-right">Variance</th>
                    <th className="table-th">Shortage Reason &amp; Remarks</th>
                    <th className="table-th">Status</th>
                    <th className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {queueRecords.map((rec) => {
                    const line = db.productionLines.find((l) => l.id === rec.lineId);
                    const sup = db.users.find((u) => u.id === rec.lineSuperiorId);
                    const reason = db.shortageReasons.find((r) => r.id === rec.shortageReasonId);
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/80">
                        <td className="table-td">
                          <p className="font-mono text-xs font-semibold text-navy-900">{rec.submissionId}</p>
                          <p className="text-[11px] text-slate-400">Rev #{rec.revisionNumber}</p>
                        </td>
                        <td className="table-td">
                          <p className="font-medium text-navy-900">{formatShortDate(rec.productionDate)}</p>
                          <p className="text-xs text-slate-500">{rec.hourLabel}</p>
                        </td>
                        <td className="table-td font-semibold text-navy-900">{line?.name}</td>
                        <td className="table-td text-slate-600">{sup?.fullName}</td>
                        <td className="table-td text-right tabular-nums">
                          <span className="text-slate-500">{formatNumber(rec.targetQty)}</span>
                          <span className="mx-1 text-slate-300">/</span>
                          <span className="font-bold text-navy-900">{formatNumber(rec.actualQty)}</span>
                          <p className="text-[11px] text-slate-400">{formatPercent(rec.achievementPct)}</p>
                        </td>
                        <td className="table-td text-right tabular-nums">
                          {rec.shortageQty > 0 ? (
                            <span className="font-semibold text-rose-600">-{formatNumber(rec.shortageQty)}</span>
                          ) : rec.excessQty > 0 ? (
                            <span className="font-semibold text-emerald-600">+{formatNumber(rec.excessQty)}</span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="table-td whitespace-normal max-w-[240px]">
                          {reason && (
                            <span className="inline-block rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 mb-1">
                              {reason.name}
                            </span>
                          )}
                          <p className="text-xs text-slate-600 leading-snug line-clamp-2">
                            {rec.shortageRemarks || 'No shortage remarks (target met).'}
                          </p>
                        </td>
                        <td className="table-td">
                          <StatusBadge status={rec.status} />
                        </td>
                        <td className="table-td text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailRecord(rec)}
                              className="btn-secondary px-2.5 py-1.5 text-xs"
                              title="View revision trail"
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                            {currentUser.canApprove && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenReview(rec, 'APPROVE')}
                                  className="btn-success px-2.5 py-1.5 text-xs"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenReview(rec, 'REJECT')}
                                  className="btn-danger px-2.5 py-1.5 text-xs"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}

      {/* Full History Table */}
      {tab === 'history' && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Submission ID</th>
                  <th className="table-th">Date / Hour</th>
                  <th className="table-th">Line</th>
                  <th className="table-th text-right">Target / Actual</th>
                  <th className="table-th">Approved By</th>
                  <th className="table-th">Status</th>
                  <th className="table-th text-right">Audit / Action</th>
                </tr>
              </thead>
              <tbody>
                {historyRecords.map((rec) => {
                  const line = db.productionLines.find((l) => l.id === rec.lineId);
                  const approver = db.users.find((u) => u.id === rec.approvedBy);
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="table-td font-mono text-xs font-semibold text-navy-900">
                        {rec.submissionId}
                        <span className="ml-1.5 text-[10px] font-sans text-slate-400">v{rec.revisionNumber}</span>
                      </td>
                      <td className="table-td">
                        {formatShortDate(rec.productionDate)} • {rec.hourLabel}
                      </td>
                      <td className="table-td font-semibold text-navy-900">{line?.name}</td>
                      <td className="table-td text-right tabular-nums">
                        {formatNumber(rec.targetQty)} / <span className="font-bold">{formatNumber(rec.actualQty)}</span>
                      </td>
                      <td className="table-td text-xs text-slate-600">
                        {approver ? `${approver.fullName} (${formatDateTime(rec.approvedAt)})` : '—'}
                      </td>
                      <td className="table-td">
                        <StatusBadge status={rec.status} locked={rec.isLocked} />
                      </td>
                      <td className="table-td text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailRecord(rec)}
                            className="btn-secondary px-2.5 py-1.5 text-xs"
                          >
                            <History className="h-3.5 w-3.5" />
                            Trail
                          </button>
                          {currentUser.roleCode === 'ADMIN' && rec.status === 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setOverrideRecord(rec);
                                setOverrideQty(String(rec.actualQty));
                                setOverrideReasonId(rec.shortageReasonId || '');
                                setOverrideRemarks(rec.shortageRemarks || '');
                                setOverrideChangeReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <Lock className="h-3 w-3" />
                              Override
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
      )}

      {/* Approve / Reject Modal */}
      <Modal
        open={Boolean(reviewRecord)}
        onClose={() => setReviewRecord(null)}
        title={decision === 'APPROVE' ? 'Approve Production Submission' : 'Reject Production Submission'}
        subtitle={reviewRecord?.submissionId}
        size="md"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setReviewRecord(null)}>
              Cancel
            </button>
            <button
              type="submit"
              form="review-form"
              className={decision === 'APPROVE' ? 'btn-success' : 'btn-danger'}
            >
              {decision === 'APPROVE' ? 'Confirm Approval & Lock' : 'Confirm Rejection'}
            </button>
          </>
        }
      >
        {reviewRecord && (
          <form id="review-form" onSubmit={handleConfirmReview} className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Target</p>
                <p className="text-lg font-bold text-navy-900 tabular-nums">{formatNumber(reviewRecord.targetQty)}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Actual</p>
                <p className="text-lg font-bold text-navy-900 tabular-nums">{formatNumber(reviewRecord.actualQty)}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">Achievement</p>
                <p className="text-lg font-bold text-navy-900 tabular-nums">{formatPercent(reviewRecord.achievementPct)}</p>
              </div>
            </div>

            {reviewRecord.shortageQty > 0 && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                <p className="font-bold">
                  Shortage of {formatNumber(reviewRecord.shortageQty)} units —{' '}
                  {db.shortageReasons.find((r) => r.id === reviewRecord.shortageReasonId)?.name}
                </p>
                <p className="mt-1">{reviewRecord.shortageRemarks}</p>
              </div>
            )}

            <div>
              <label className="label-text">
                {decision === 'REJECT' ? 'Rejection Remarks (Compulsory)' : 'Approval Remarks (Optional)'}
              </label>
              <textarea
                rows={3}
                required={decision === 'REJECT'}
                minLength={decision === 'REJECT' ? 5 : 0}
                value={reviewRemarks}
                onChange={(e) => setReviewRemarks(e.target.value)}
                placeholder={
                  decision === 'REJECT'
                    ? 'Explain clearly what must be corrected before resubmission...'
                    : 'Optional verification note...'
                }
                className="input-field"
              />
            </div>

            {decision === 'APPROVE' && (
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                Approved records become permanently locked against ordinary edits and count toward official totals.
              </p>
            )}
          </form>
        )}
      </Modal>

      {/* Revision & Approval Trail Modal */}
      <Modal
        open={Boolean(detailRecord)}
        onClose={() => setDetailRecord(null)}
        title="Submission Audit & Revision History"
        subtitle={detailRecord?.submissionId}
        size="lg"
      >
        {detailRecord && (
          <div className="space-y-6">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Approval Workflow Trail
              </h4>
              <div className="space-y-2.5">
                {db.productionApprovals
                  .filter((pa) => pa.hourlyProductionId === detailRecord.id)
                  .map((pa) => (
                    <div key={pa.id} className="rounded-xl border border-slate-200 p-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-navy-900">
                          {pa.action} <span className="font-normal text-slate-500">(Rev #{pa.revisionNumber})</span>
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          By {pa.actorName} ({pa.actorCode} • {pa.actorRole})
                        </p>
                        {pa.remarks && <p className="text-xs text-slate-700 mt-1 italic">"{pa.remarks}"</p>}
                      </div>
                      <span className="text-[11px] text-slate-400 whitespace-nowrap">{formatDateTime(pa.createdAt)}</span>
                    </div>
                  ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Revision History
              </h4>
              <div className="space-y-2">
                {db.productionRevisions
                  .filter((pr) => pr.hourlyProductionId === detailRecord.id)
                  .map((pr) => (
                    <div key={pr.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                      <div className="flex items-center justify-between font-semibold text-navy-900">
                        <span>Rev #{pr.revisionNumber} — {pr.action}</span>
                        <span className="text-slate-400 font-normal">{formatDateTime(pr.changedAt)}</span>
                      </div>
                      <p className="text-slate-600 mt-1">
                        Quantity: {pr.previousActualQty ?? 'Not Submitted'} → <strong>{pr.newActualQty}</strong> (Target: {pr.targetQty})
                      </p>
                      <p className="text-slate-500 mt-0.5">Changed by {pr.changedByName} • {pr.reasonForChange}</p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Admin Authorized Correction Modal */}
      <Modal
        open={Boolean(overrideRecord)}
        onClose={() => setOverrideRecord(null)}
        title="Authorized Correction on Approved Record"
        subtitle={overrideRecord?.submissionId}
        size="md"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOverrideRecord(null)}>
              Cancel
            </button>
            <button type="submit" form="override-form" className="btn-primary">
              Apply Audited Correction
            </button>
          </>
        }
      >
        {overrideRecord && (
          <form id="override-form" onSubmit={handleConfirmOverride} className="space-y-4">
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              Original approved values are preserved permanently in the Revision History and Audit Log.
            </div>
            <div>
              <label className="label-text">Corrected Actual Production (Target: {overrideRecord.targetQty})</label>
              <input
                type="number"
                step="0.001"
                min="0"
                required
                value={overrideQty}
                onChange={(e) => setOverrideQty(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Shortage Reason (required if below target)</label>
              <select
                value={overrideReasonId}
                onChange={(e) => setOverrideReasonId(e.target.value)}
                className="input-field"
              >
                <option value="">None (on/above target)</option>
                {db.shortageReasons.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Shortage Remarks</label>
              <textarea
                rows={2}
                value={overrideRemarks}
                onChange={(e) => setOverrideRemarks(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Mandatory Authorization Reason (min 8 chars)</label>
              <textarea
                rows={2}
                required
                minLength={8}
                value={overrideChangeReason}
                onChange={(e) => setOverrideChangeReason(e.target.value)}
                placeholder="Reference incident ticket or physical recount approval..."
                className="input-field"
              />
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
