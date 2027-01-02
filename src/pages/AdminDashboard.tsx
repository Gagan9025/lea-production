import React, { useState } from 'react';
import { AppShell, NavIcons, type NavItem } from '@/components/AppShell';
import { OverviewAnalytics } from '@/components/OverviewAnalytics';
import { ZoneHourlyTotalMatrix } from '@/components/ZoneHourlyTotalMatrix';
import { UserManagementView } from '@/components/UserManagementView';
import {
  LinesManagementView,
  ShiftsConfigView,
  TargetConfigView,
} from '@/components/LinesShiftsTargetsView';
import { HourlyBoardView } from '@/components/HourlyBoardView';
import { ApprovalQueueView } from '@/components/ApprovalQueueView';
import { ReportsView } from '@/components/ReportsView';
import { AuditLogsView } from '@/components/AuditLogsView';
import { ManagementReviewView } from '@/components/ManagementReviewView';
import { useApp } from '@/context/AppContext';

export const AdminDashboard: React.FC = () => {
  const { pendingApprovalCount } = useApp();
  const [activeTab, setActiveTab] = useState('overview');
  const [drillLineId, setDrillLineId] = useState<string | undefined>(undefined);

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Executive Overview', icon: NavIcons.Dashboard },
    { id: 'pm_review', label: 'PM Review', icon: NavIcons.Analytics },
    { id: 'fm_review', label: 'FM Review', icon: NavIcons.Reports },
    { id: 'hourly', label: 'Hourly Monitoring', icon: NavIcons.Live },
    { id: 'approvals', label: 'Approvals & Overrides', icon: NavIcons.Approvals, badge: pendingApprovalCount },
    { id: 'targets', label: 'Daily / Hourly Targets', icon: NavIcons.Targets },
    { id: 'lines', label: 'Production Lines', icon: NavIcons.Lines },
    { id: 'shifts', label: 'Working Hours', icon: NavIcons.Shifts },
    { id: 'users', label: 'User Management', icon: NavIcons.Users },
    { id: 'reports', label: 'Reports & Exports', icon: NavIcons.Reports },
    { id: 'audit', label: 'Audit History', icon: NavIcons.Audit },
  ];

  const meta: Record<string, { title: string; subtitle: string; controls?: boolean }> = {
    overview: { title: 'Admin Executive Dashboard', subtitle: 'Live plant-wide target achievement, approvals & shortage monitoring' },
    pm_review: { title: 'PM Review', subtitle: 'Production Manager daily target, hourly actual & highlighted drop sheet' },
    fm_review: { title: 'FM Review', subtitle: 'Factory Manager zone scorecards, top drop reasons & critical drops' },
    hourly: { title: 'Hourly Production Monitor', subtitle: 'Detailed target vs actual schedule across all production lines' },
    approvals: { title: 'Approvals & Authorized Overrides', subtitle: 'Monitor queue and apply audited corrections when required', controls: false },
    targets: { title: 'Target Calculation Engine', subtitle: 'Balanced whole-unit and decimal hourly target distribution' },
    lines: { title: 'Production Line Management', subtitle: 'Create and configure manufacturing lines dynamically', controls: false },
    shifts: { title: 'Working Hours & Break Schedule', subtitle: 'Single daily schedule (8:30 AM – 5:00 PM, Lunch 12:30 PM – 1:00 PM)', controls: false },
    users: { title: 'User Accounts & RBAC', subtitle: 'Line Superiors, Production In-charges, line scoping & permissions', controls: false },
    reports: { title: 'Reports & Exports', subtitle: 'Download formatted Excel (.xlsx) and PDF (.pdf) reports', controls: false },
    audit: { title: 'Security Audit Trail', subtitle: 'Immutable history of all critical system operations', controls: false },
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
      {activeTab === 'hourly' && <HourlyBoardView initialLineId={drillLineId} />}
      {activeTab === 'approvals' && <ApprovalQueueView />}
      {activeTab === 'targets' && <TargetConfigView />}
      {activeTab === 'lines' && <LinesManagementView />}
      {activeTab === 'shifts' && <ShiftsConfigView />}
      {activeTab === 'users' && <UserManagementView />}
      {activeTab === 'reports' && <ReportsView />}
      {activeTab === 'audit' && <AuditLogsView />}
    </AppShell>
  );
};
