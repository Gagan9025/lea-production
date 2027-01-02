import React, { useMemo, useState } from 'react';
import { AppShell, NavIcons, type NavItem } from '@/components/AppShell';
import { OverviewAnalytics } from '@/components/OverviewAnalytics';
import { ZoneHourlyTotalMatrix } from '@/components/ZoneHourlyTotalMatrix';
import { HourlyBoardView } from '@/components/HourlyBoardView';
import { ApprovalQueueView } from '@/components/ApprovalQueueView';
import { ReportsView } from '@/components/ReportsView';
import { ManagementReviewView } from '@/components/ManagementReviewView';
import { SectionHeader } from '@/components/ui';
import { useApp } from '@/context/AppContext';
import { getAccessibleLines } from '@/services/dataService';
import { formatPercent, round2 } from '@/lib/calculations';

const SuperiorPerformanceView: React.FC = () => {
  const { db, currentUser } = useApp();

  const lineIds = useMemo(
    () => new Set(currentUser ? getAccessibleLines(currentUser, db).map((l) => l.id) : []),
    [currentUser, db],
  );

  const rows = useMemo(() => {
    return db.users
      .filter(
        (u) =>
          u.roleCode === 'SUPERIOR' &&
          (currentUser?.roleCode === 'ADMIN' ||
            u.assignedLineIds.some((lid) => lineIds.has(lid))),
      )
      .map((u) => {
        const subs = db.hourlyProduction.filter(
          (hp) => hp.lineSuperiorId === u.id && lineIds.has(hp.lineId),
        );
        const approved = subs.filter((s) => s.status === 'APPROVED').length;
        const rejected = subs.filter((s) => s.status === 'REJECTED').length;
        const pending = subs.filter((s) => s.status === 'PENDING_APPROVAL' || s.status === 'RESUBMITTED').length;
        const avgAch = subs.length ? round2(subs.reduce((sum, s) => sum + s.achievementPct, 0) / subs.length) : 0;
        const approvalRate = subs.length ? round2((approved / subs.length) * 100) : 0;
        const assignedNames = u.assignedLineIds
          .map((id) => db.productionLines.find((l) => l.id === id)?.name)
          .filter(Boolean)
          .join(', ');
        return {
          user: u,
          assignedNames,
          total: subs.length,
          approved,
          pending,
          rejected,
          avgAch,
          approvalRate,
        };
      });
  }, [db, lineIds, currentUser?.roleCode]);

  if (!currentUser) return null;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Line Superior Performance"
        subtitle="Submission volume, approval rates, rejections, and average hourly target achievement across assigned lines."
      />
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Line Superior</th>
                <th className="table-th">Assigned Lines</th>
                <th className="table-th text-right">Total Submissions</th>
                <th className="table-th text-right">Approved</th>
                <th className="table-th text-right">Pending</th>
                <th className="table-th text-right">Rejected</th>
                <th className="table-th text-right">Approval Rate</th>
                <th className="table-th text-right">Avg Achievement</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.user.id} className="hover:bg-slate-50/70">
                  <td className="table-td">
                    <p className="font-semibold text-navy-900">{r.user.fullName}</p>
                    <p className="text-[11px] font-mono text-slate-400">{r.user.userCode}</p>
                  </td>
                  <td className="table-td text-xs text-slate-600">{r.assignedNames || 'None'}</td>
                  <td className="table-td text-right font-semibold tabular-nums">{r.total}</td>
                  <td className="table-td text-right font-semibold text-emerald-700 tabular-nums">{r.approved}</td>
                  <td className="table-td text-right font-medium text-amber-700 tabular-nums">{r.pending}</td>
                  <td className="table-td text-right font-medium text-rose-600 tabular-nums">{r.rejected}</td>
                  <td className="table-td text-right font-bold text-navy-900 tabular-nums">
                    {formatPercent(r.approvalRate)}
                  </td>
                  <td className="table-td text-right font-bold text-navy-900 tabular-nums">
                    {formatPercent(r.avgAch)}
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

export const InChargeDashboard: React.FC = () => {
  const { db, currentUser, pendingApprovalCount } = useApp();
  const [activeTab, setActiveTab] = useState('overview');
  const [drillLineId, setDrillLineId] = useState<string | undefined>(undefined);

  const myZones = useMemo(() => {
    if (!currentUser?.assignedZoneIds?.length) return [];
    const set = new Set(currentUser.assignedZoneIds);
    return db.zones.filter((z) => set.has(z.id));
  }, [db.zones, currentUser?.assignedZoneIds]);

  const zoneTitle =
    myZones.length > 0 ? myZones.map((z) => z.zoneCode).join(', ') : 'Assigned Lines';

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Zone Totals & Overview', icon: NavIcons.Dashboard },
    { id: 'pm_review', label: 'PM Review', icon: NavIcons.Analytics },
    { id: 'fm_review', label: 'FM Review', icon: NavIcons.Reports },
    { id: 'approvals', label: 'Approval Queue', icon: NavIcons.Approvals, badge: pendingApprovalCount },
    { id: 'hourly', label: 'Hourly Line Details', icon: NavIcons.Live },
    { id: 'performance', label: 'Supervisor Performance', icon: NavIcons.Analytics },
    { id: 'reports', label: 'Reports & Exports', icon: NavIcons.Reports },
  ];

  const meta: Record<string, { title: string; subtitle: string; controls?: boolean }> = {
    overview: {
      title: `Zone In-charge Dashboard (${zoneTitle})`,
      subtitle: `${currentUser?.fullName || ''} (${currentUser?.userCode || ''}) — combined hourly totals across your zone lines`,
    },
    pm_review: {
      title: `PM Review (${zoneTitle})`,
      subtitle: 'Production Manager daily target, hourly actual & highlighted drop sheet',
    },
    fm_review: {
      title: `FM Review (${zoneTitle})`,
      subtitle: 'Factory Manager zone scorecard, top drop reasons & critical drops',
    },
    approvals: { title: 'Submission Approval Queue', subtitle: 'Review shortage reasons, approve & lock, or reject with remarks', controls: false },
    hourly: { title: 'Hourly Production Table', subtitle: 'Inspect line-by-line cumulative output & variance details' },
    performance: { title: 'Line Supervisor Performance', subtitle: 'Submission reliability and target achievement ranking', controls: false },
    reports: { title: 'Production Reports & Exports', subtitle: 'Daily, weekly, monthly, and shortage Excel/PDF exports', controls: false },
  };

  const active = meta[activeTab] || meta.overview;

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      navItems={navItems}
      pageTitle={active.title}
      pageSubtitle={active.subtitle}
      showDateShiftControls={active.controls !== false}
    >
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <ZoneHourlyTotalMatrix
            onOpenLine={(lineId) => {
              setDrillLineId(lineId);
              setActiveTab('hourly');
            }}
          />
          <OverviewAnalytics
            onOpenLine={(lineId) => {
              setDrillLineId(lineId);
              setActiveTab('hourly');
            }}
            onOpenApprovals={() => setActiveTab('approvals')}
          />
        </div>
      )}
      {activeTab === 'pm_review' && <ManagementReviewView mode="PM" />}
      {activeTab === 'fm_review' && <ManagementReviewView mode="FM" />}
      {activeTab === 'approvals' && <ApprovalQueueView />}
      {activeTab === 'hourly' && <HourlyBoardView initialLineId={drillLineId} />}
      {activeTab === 'performance' && <SuperiorPerformanceView />}
      {activeTab === 'reports' && <ReportsView />}
    </AppShell>
  );
};
