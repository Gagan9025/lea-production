import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckSquare,
  Clock,
  Factory,
  FileSpreadsheet,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  RotateCcw,
  ShieldCheck,
  Target,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  changePassword,
  loadDemoDatabase,
  markAllNotificationsRead,
  markNotificationRead,
  resetDemoDatabase,
} from '@/services/dataService';
import { formatDateTime } from '@/lib/calculations';
import { cn, ROLE_LABELS } from '@/lib/utils';
import { ConfirmDialog, Modal } from './ui';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export const AppShell: React.FC<{
  activeTab: string;
  onTabChange: (tab: string) => void;
  navItems: NavItem[];
  pageTitle: string;
  pageSubtitle?: string;
  showDateShiftControls?: boolean;
  children: React.ReactNode;
}> = ({
  activeTab,
  onTabChange,
  navItems,
  pageTitle,
  pageSubtitle,
  showDateShiftControls = true,
  children,
}) => {
  const {
    db,
    currentUser,
    selectedDate,
    setSelectedDate,
    selectedShiftId,
    setSelectedShiftId,
    logout,
    pushToast,
    refresh,
    unreadNotificationCount,
    syncState,
    retrySync,
    triggerLoader,
  } = useApp();

  const handleTabSelect = (tabId: string) => {
    if (tabId !== activeTab) {
      const target = navItems.find((n) => n.id === tabId);
      triggerLoader('page', target ? `OPENING ${target.label}` : 'LOADING VIEW', 380);
      onTabChange(tabId);
    }
  };

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  const myNotifications = useMemo(() => {
    if (!currentUser) return [];
    return db.notifications.filter((n) => n.userId === currentUser.id).slice(0, 25);
  }, [db.notifications, currentUser]);

  if (!currentUser) return null;

  const handlePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd !== confirmPwd) {
      pushToast({ type: 'error', title: 'Passwords do not match' });
      return;
    }
    try {
      changePassword(currentUser.id, currPwd, newPwd);
      setCurrPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setPwdModalOpen(false);
      refresh();
      pushToast({ type: 'success', title: 'Password updated successfully' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Password update failed', description: err.message });
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-navy-900 text-white">
      {/* Official Brand Header */}
      <div className="px-4 py-4 border-b border-white/10">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 rounded-xl bg-white px-3 py-2.5 shadow-md ring-1 ring-white/25 flex items-center justify-center">
            <img
              src="/logo.png"
              alt="Aditya Birla Lifestyle Brands"
              className="h-12 w-auto max-w-full object-contain"
            />
          </div>
          <button
            type="button"
            className="lg:hidden rounded-lg p-1 text-slate-300 hover:text-white shrink-0"
            onClick={() => setMobileMenuOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300/90 text-center mt-2">
          Hourly Production Monitor
        </p>
      </div>

      {/* Role indicator pill */}
      <div className="px-4 pt-4 pb-2">
        <div className="rounded-lg bg-navy-800/90 border border-white/10 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            Active Workspace
          </p>
          <p className="text-xs font-semibold text-white mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            {ROLE_LABELS[currentUser.roleCode]}
          </p>
          <p className="text-[11px] text-slate-300 mt-0.5">
            {currentUser.accessLevel === 'VIEW_ONLY' ? 'View Only Access' : 'View & Edit Access'}
            {currentUser.canApprove && currentUser.roleCode !== 'ADMIN' ? ' • Approver' : ''}
          </p>
        </div>
      </div>

      {/* Navigation links */}
      <nav className="flex-1 overflow-y-auto sidebar-scroll px-3 py-3 space-y-1">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                handleTabSelect(item.id);
                setMobileMenuOpen(false);
              }}
              className={cn(
                'w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all',
                active
                  ? 'bg-white text-navy-900 shadow-sm'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white',
              )}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className={cn('shrink-0', active ? 'text-navy-900' : 'text-slate-400')}>
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                    active ? 'bg-amber-500 text-white' : 'bg-amber-400/90 text-navy-950',
                  )}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Mobile Admin Database Actions (matches desktop header) */}
      {currentUser.roleCode === 'ADMIN' && (
        <div className="sm:hidden px-4 pb-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              triggerLoader('sync', 'LOADING DEMO ZONES, LINES & ACCOUNTS', 900);
              loadDemoDatabase();
              refresh();
              setMobileMenuOpen(false);
              pushToast({
                type: 'success',
                title: 'Demo IDs & data loaded',
                description: '3 Zones, 15 Lines, ZIC-001..003, LS-001..016 ready.',
              });
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-2 text-xs font-semibold text-white hover:bg-white/25"
          >
            <Factory className="h-3.5 w-3.5" />
            Load Demo
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setResetConfirmOpen(true);
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear DB
          </button>
        </div>
      )}

      {/* Live Firebase Firestore status badge */}
      <div className="px-4 py-2">
        <div
          className="rounded-lg border border-white/10 bg-navy-950/60 px-3 py-2 flex items-center gap-2"
          title={syncState.errorMessage || `Project: ${syncState.projectId}`}
        >
          <span
            className={cn(
              'h-2 w-2 rounded-full shrink-0',
              syncState.status === 'live'
                ? 'bg-emerald-400 animate-pulse'
                : syncState.status === 'error'
                  ? 'bg-rose-400'
                  : 'bg-amber-400 animate-pulse',
            )}
          />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-200 truncate">
              {syncState.status === 'live'
                ? 'Firebase Live'
                : syncState.status === 'seeding'
                  ? 'Seeding Firestore…'
                  : syncState.status === 'connecting'
                    ? 'Connecting Firebase…'
                    : syncState.status === 'error'
                      ? 'Firebase Sync Issue'
                      : 'Local Store'}
            </p>
            <p className="text-[10px] text-slate-400 truncate">{syncState.projectId}</p>
          </div>
        </div>
      </div>

      {/* User Footer */}
      <div className="p-3 border-t border-white/10">
        <div className="rounded-xl bg-navy-800/80 p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-bold text-white">
              {currentUser.fullName
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{currentUser.fullName}</p>
              <p className="text-[11px] text-slate-300 truncate">{currentUser.userCode}</p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPwdModalOpen(true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/20 transition-colors"
            >
              <KeyRound className="h-3 w-3" />
              Password
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/35 transition-colors"
            >
              <LogOut className="h-3 w-3" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-[100dvh] min-h-[100dvh] overflow-hidden bg-navy-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-navy-800">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10 shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-base sm:text-lg font-bold text-navy-900 truncate">{pageTitle}</h1>
                <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live
                </span>
              </div>
              {pageSubtitle && (
                <p className="text-xs text-slate-500 truncate hidden sm:block">{pageSubtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {showDateShiftControls && (
              <div className="hidden md:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
                <CalendarClock className="h-4 w-4 text-navy-700" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-navy-900 focus:outline-none"
                  aria-label="Production date"
                />
                <span className="h-4 w-px bg-slate-300" />
                <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                  8:30 AM – 5:00 PM
                </span>
              </div>
            )}

            {currentUser.roleCode === 'ADMIN' && (
              <div className="hidden sm:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    loadDemoDatabase();
                    refresh();
                    pushToast({
                      type: 'success',
                      title: 'Demo IDs & data loaded',
                      description: '3 Zones, 15 Lines, ZIC-001..003, LS-001..016 ready.',
                    });
                  }}
                  title="Load demo IDs, zones, lines & sample production data"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-navy-200 bg-navy-50 px-2.5 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-100"
                >
                  <Factory className="h-3.5 w-3.5" />
                  Load Demo
                </button>
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  title="Clear all operational data for fresh manual entry"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-navy-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear DB
                </button>
              </div>
            )}

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-navy-900 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadNotificationCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white border border-slate-200 shadow-elevated z-40 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
                      <div>
                        <p className="text-sm font-bold text-navy-900">Notifications</p>
                        <p className="text-[11px] text-slate-500">
                          {unreadNotificationCount} unread
                        </p>
                      </div>
                      {unreadNotificationCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            markAllNotificationsRead(currentUser.id);
                            refresh();
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-navy-700 hover:text-navy-900"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                      {myNotifications.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-500">
                          No notifications yet.
                        </div>
                      ) : (
                        myNotifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              markNotificationRead(currentUser.id, n.id);
                              refresh();
                            }}
                            className={cn(
                              'w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors',
                              !n.isRead && 'bg-navy-50/70',
                            )}
                          >
                            <div className="flex items-start gap-2.5">
                              <span
                                className={cn(
                                  'mt-1.5 h-2 w-2 rounded-full shrink-0',
                                  n.type === 'REJECTED'
                                    ? 'bg-rose-500'
                                    : n.type === 'APPROVED'
                                      ? 'bg-emerald-500'
                                      : n.type === 'SUBMITTED' || n.type === 'RESUBMITTED'
                                        ? 'bg-amber-500'
                                        : 'bg-navy-600',
                                )}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-navy-900">{n.title}</p>
                                <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                                  {n.message}
                                </p>
                                <p className="text-[10px] text-slate-400 mt-1">
                                  {formatDateTime(n.createdAt)}
                                </p>
                              </div>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
            {/* 1-Tap Switch Account / Sign Out Button (always visible on mobile & desktop) */}
            <button
              type="button"
              onClick={logout}
              title={`Switch account / Sign out (${currentUser.userCode})`}
              aria-label="Switch account or sign out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 transition-colors shrink-0"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Switch ID</span>
            </button>
          </div>
        </header>

        {/* Mobile date bar */}
        {showDateShiftControls && (
          <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="input-field py-1.5 text-xs flex-1"
            />
            <span className="text-xs font-semibold text-slate-600 whitespace-nowrap px-2">
              8:30 AM – 5:00 PM
            </span>
          </div>
        )}

        {/* Firebase Setup / Sync Error Banner */}
        {syncState.status === 'error' && (
          <div className="bg-rose-50 border-b border-rose-200 px-4 sm:px-6 py-2 flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-rose-800 truncate">
              <strong>Firestore ({syncState.projectId}):</strong> {syncState.errorMessage}
            </p>
            <button
              type="button"
              onClick={retrySync}
              className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 shrink-0"
            >
              Retry Sync
            </button>
          </div>
        )}

        {/* Temporary Password Banner */}
        {currentUser.mustChangePassword && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-amber-900">
              You are signed in with a temporary password. Please update your password for account security.
            </p>
            <button
              type="button"
              onClick={() => setPwdModalOpen(true)}
              className="text-xs font-bold text-amber-900 underline shrink-0"
            >
              Change Password
            </button>
          </div>
        )}

        {/* Scrollable Workspace Body */}
        <main className="flex-1 overflow-y-auto p-3.5 sm:p-5 lg:p-6 pb-20 lg:pb-6">
          <div className="mx-auto max-w-[1600px]">{children}</div>
        </main>

        {/* Mobile / Small-Tablet Bottom Navigation Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-2 pt-1.5 pb-safe flex items-center justify-around shadow-[0_-4px_16px_rgba(11,31,58,0.06)]"
        >
          {navItems.slice(0, 4).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabSelect(item.id)}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 min-w-[64px] min-h-[46px] transition-colors',
                  active ? 'text-navy-900 bg-navy-100/80' : 'text-slate-500 active:bg-slate-100',
                )}
              >
                <span className="relative">
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-semibold truncate max-w-[68px]">
                  {item.label.split(' ')[0]}
                </span>
              </button>
            );
          })}
          {navItems.length > 4 && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 min-w-[56px] min-h-[46px] text-slate-500 active:bg-slate-100"
            >
              <Menu className="h-4 w-4" />
              <span className="text-[10px] font-semibold">More</span>
            </button>
          )}
        </nav>
      </div>

      {/* Change Password Modal */}
      <Modal
        open={pwdModalOpen}
        onClose={() => setPwdModalOpen(false)}
        title="Change Account Password"
        subtitle={`Signed in as ${currentUser.userCode} (${currentUser.fullName})`}
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setPwdModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="change-pwd-form" className="btn-primary">
              Update Password
            </button>
          </>
        }
      >
        <form id="change-pwd-form" onSubmit={handlePasswordChange} className="space-y-4">
          <div>
            <label className="label-text">Current Password</label>
            <input
              type="password"
              required
              value={currPwd}
              onChange={(e) => setCurrPwd(e.target.value)}
              className="input-field"
              placeholder="Enter current password"
            />
          </div>
          <div>
            <label className="label-text">New Password (min 8 characters)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              className="input-field"
              placeholder="Enter strong new password"
            />
          </div>
          <div>
            <label className="label-text">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              className="input-field"
              placeholder="Re-enter new password"
            />
          </div>
        </form>
      </Modal>

      {/* Clear Database Confirm */}
      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          resetDemoDatabase();
          refresh();
          pushToast({
            type: 'success',
            title: 'Database cleared',
            description: 'All zones, lines, users, targets, and production records emptied for manual entry.',
          });
        }}
        title="Clear All Operational Data?"
        description="This permanently empties all zones, production lines, supervisors, zone in-charges, targets, and production records so you can enter fresh real data. Only Main Admin (ADM-001), Working Hours (8:30 AM – 5:00 PM), and the 8 standard drop reasons are kept."
        confirmLabel="Clear Database"
        tone="danger"
      />
    </div>
  );
};

// Re-export commonly used nav icons for clean dashboard files
export const NavIcons = {
  Dashboard: <LayoutDashboard className="h-4 w-4" />,
  Users: <Users className="h-4 w-4" />,
  Lines: <Factory className="h-4 w-4" />,
  Shifts: <Clock className="h-4 w-4" />,
  Targets: <Target className="h-4 w-4" />,
  Approvals: <CheckSquare className="h-4 w-4" />,
  Reports: <FileSpreadsheet className="h-4 w-4" />,
  Audit: <History className="h-4 w-4" />,
  Analytics: <BarChart3 className="h-4 w-4" />,
  Live: <Activity className="h-4 w-4" />,
};
