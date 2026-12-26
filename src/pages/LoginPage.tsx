import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ClipboardCheck,
  Eye,
  Factory,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { RoleCode, User } from '@/types/domain';
import { cn } from '@/lib/utils';

type FilterTab = 'ALL' | 'ADMIN' | 'INCHARGE' | 'SUPERIOR';

function getUserScopeLabel(user: User, zoneMap: Map<string, string>, lineMap: Map<string, string>): string {
  if (user.roleCode === 'ADMIN') return 'All zones & lines • Full control';
  if (user.roleCode === 'INCHARGE') {
    const zNames = (user.assignedZoneIds || []).map((id) => zoneMap.get(id)).filter(Boolean);
    if (zNames.length > 0) return zNames.join(', ');
    const lNames = user.assignedLineIds.map((id) => lineMap.get(id)).filter(Boolean);
    return lNames.length > 0 ? lNames.join(', ') : 'Unassigned';
  }
  const lineName = user.assignedLineIds.map((id) => lineMap.get(id)).filter(Boolean).join(', ');
  const accessText = user.accessLevel === 'VIEW_ONLY' ? 'View Only' : 'Enter & Submit';
  return lineName ? `${lineName} • ${accessText}` : accessText;
}

export const LoginPage: React.FC = () => {
  const { db, login, pushToast } = useApp();
  const [identifier, setIdentifier] = useState('ADM-001');
  const [password, setPassword] = useState('Password@123');
  const [error, setError] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');

  const zoneMap = useMemo(
    () => new Map(db.zones.map((z) => [z.id, z.zoneCode])),
    [db.zones],
  );
  const lineMap = useMemo(
    () => new Map(db.productionLines.map((l) => [l.id, l.name])),
    [db.productionLines],
  );

  const activeUsers = useMemo(() => {
    const order: Record<RoleCode, number> = { ADMIN: 0, INCHARGE: 1, SUPERIOR: 2 };
    return db.users
      .filter((u) => u.isActive)
      .sort((a, b) => {
        const rd = order[a.roleCode] - order[b.roleCode];
        if (rd !== 0) return rd;
        return a.userCode.localeCompare(b.userCode);
      });
  }, [db.users]);

  const filteredUsers = useMemo(() => {
    if (filterTab === 'ALL') return activeUsers;
    return activeUsers.filter((u) => u.roleCode === filterTab);
  }, [activeUsers, filterTab]);

  const counts = useMemo(
    () => ({
      ALL: activeUsers.length,
      ADMIN: activeUsers.filter((u) => u.roleCode === 'ADMIN').length,
      INCHARGE: activeUsers.filter((u) => u.roleCode === 'INCHARGE').length,
      SUPERIOR: activeUsers.filter((u) => u.roleCode === 'SUPERIOR').length,
    }),
    [activeUsers],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const user = login(identifier, password);
      pushToast({
        type: 'success',
        title: `Welcome back, ${user.fullName}`,
        description: `Signed in with ${user.roleCode} workspace access.`,
      });
    } catch (err: any) {
      setError(err.message || 'Sign-in failed.');
    }
  };

  const quickLogin = (user: User) => {
    const pwd = user.password || 'Password@123';
    setIdentifier(user.userCode);
    setPassword(pwd);
    setError('');
    try {
      const signed = login(user.userCode, pwd);
      pushToast({
        type: 'success',
        title: `Signed in as ${signed.fullName}`,
        description: `${signed.userCode} • ${signed.accessLevel === 'VIEW_ONLY' ? 'View Only' : 'View & Edit'}`,
      });
    } catch (err: any) {
      setError(err.message);
    }
  };

  const getRoleStyle = (user: User) => {
    if (user.roleCode === 'ADMIN') {
      return {
        label: 'Main Admin',
        icon: ShieldCheck,
        tone: 'border-navy-200 hover:border-navy-600 hover:bg-navy-50/70',
      };
    }
    if (user.roleCode === 'INCHARGE') {
      return {
        label: 'Zone In-charge',
        icon: ClipboardCheck,
        tone: 'border-emerald-200 hover:border-emerald-500 hover:bg-emerald-50/60',
      };
    }
    if (user.accessLevel === 'VIEW_ONLY') {
      return {
        label: 'View Only',
        icon: Eye,
        tone: 'border-slate-200 hover:border-slate-500 hover:bg-slate-50',
      };
    }
    return {
      label: 'Line Supervisor',
      icon: UserCheck,
      tone: 'border-blue-200 hover:border-blue-500 hover:bg-blue-50/60',
    };
  };

  return (
    <div className="min-h-[100dvh] bg-navy-50 flex flex-col lg:flex-row">
      {/* Compact Brand Header on Mobile / Full Panel on Desktop */}
      <div className="lg:w-[44%] xl:w-[46%] bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white px-5 py-4 sm:px-8 sm:py-6 lg:p-12 flex flex-col justify-between relative overflow-hidden shrink-0">
        <div className="hidden lg:block absolute -top-24 -right-24 h-80 w-80 rounded-full bg-white/5 blur-3xl pointer-events-none" />
        <div className="hidden lg:block absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-blue-400/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 lg:h-11 lg:w-11 shrink-0 items-center justify-center rounded-xl bg-white text-navy-900 shadow-lg">
              <Factory className="h-5 w-5 lg:h-6 lg:w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg lg:text-xl font-bold tracking-tight truncate">
                ProdTrack Industrial
              </h1>
              <p className="text-[11px] lg:text-xs text-slate-300 truncate">
                Hourly Production Management System
              </p>
            </div>
          </div>

          <div className="flex lg:hidden items-center gap-1.5 shrink-0 text-[10px] font-bold">
            <span className="rounded-lg bg-white/10 px-2 py-1 tabular-nums">
              {db.productionLines.length}L
            </span>
            <span className="rounded-lg bg-white/10 px-2 py-1 tabular-nums">
              {db.zones.length}Z
            </span>
          </div>
        </div>

        {/* Rich Marketing Panel: Desktop only so mobile users immediately see Sign-In + All Logins */}
        <div className="hidden lg:block relative z-10 my-0">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-slate-100">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Firebase Cloud Firestore Connected • lea-production
          </span>
          <h2 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight">
            Real-Time Floor Visibility.
            <br />
            <span className="text-sky-300">Zero Unexplained Shortages.</span>
          </h2>
          <p className="mt-4 text-base text-slate-300 max-w-md leading-relaxed">
            Manage multi-line hourly targets, enforce mandatory drop reporting, route drops
            through Zone In-charge approval queues, and export boardroom-ready Excel &amp; PDF reports.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-4 max-w-md">
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
              <p className="text-2xl font-bold tabular-nums">{db.productionLines.length}</p>
              <p className="text-xs text-slate-300 mt-0.5">Active Lines</p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
              <p className="text-2xl font-bold tabular-nums">{db.zones.length}</p>
              <p className="text-xs text-slate-300 mt-0.5">Prod Zones</p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
              <p className="text-2xl font-bold tabular-nums">{activeUsers.length}</p>
              <p className="text-xs text-slate-300 mt-0.5">User Logins</p>
            </div>
          </div>
        </div>

        <div className="hidden lg:block relative z-10 text-xs text-slate-400">
          Powered by live Firebase Cloud Firestore (lea-production) with real-time dashboard sync.
        </div>
      </div>

      {/* Sign-In Card + Complete Scrollable Login Directory */}
      <div className="flex-1 bg-navy-50 flex items-start lg:items-center justify-center p-4 sm:p-6 lg:p-10 pb-8">
        <div className="w-full max-w-lg">
          <div className="card p-5 sm:p-7 shadow-elevated">
            <div className="flex items-center gap-2 text-navy-900 mb-1">
              <Lock className="h-4 w-4 text-navy-700" />
              <span className="text-xs font-bold uppercase tracking-wider text-navy-700">
                Secure Role Sign-In
              </span>
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-navy-900">Sign in to your account</h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Enter your User ID or tap any account below to sign in instantly.
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
              {error && (
                <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label-text" htmlFor="login-id">
                    User ID or Email
                  </label>
                  <input
                    id="login-id"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="input-field min-h-[42px]"
                    placeholder="e.g. ADM-001"
                  />
                </div>

                <div>
                  <label className="label-text" htmlFor="login-password">
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input-field min-h-[42px]"
                    placeholder="Enter password"
                  />
                </div>
              </div>

              <button type="submit" className="btn-primary w-full min-h-[44px] py-2.5">
                Sign In
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* ALL Active Login IDs with Mobile-Friendly Role Filter Tabs */}
            <div className="mt-6 pt-5 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  All Login IDs ({filteredUsers.length})
                </p>
                <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                  Default: Password@123
                </span>
              </div>

              {/* Filter Chips */}
              <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2 -mx-1 px-1">
                {(
                  [
                    { id: 'ALL', label: `All (${counts.ALL})` },
                    { id: 'ADMIN', label: `Admin (${counts.ADMIN})` },
                    { id: 'INCHARGE', label: `Zones (${counts.INCHARGE})` },
                    { id: 'SUPERIOR', label: `Lines (${counts.SUPERIOR})` },
                  ] as Array<{ id: FilterTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={cn(
                      'shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors',
                      filterTab === tab.id
                        ? 'bg-navy-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* All Accounts List — fully scrollable on both mobile & desktop */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[380px] sm:max-h-[320px] overflow-y-auto pr-0.5">
                {filteredUsers.map((user) => {
                  const style = getRoleStyle(user);
                  const Icon = style.icon;
                  return (
                    <button
                      key={user.id}
                      type="button"
                      onClick={() => quickLogin(user)}
                      className={cn(
                        'w-full text-left rounded-xl border p-2.5 transition-all flex items-center justify-between gap-2 active:scale-[0.99]',
                        style.tone,
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-navy-900">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-navy-900 leading-tight break-words">
                            <span className="font-mono text-navy-800">{user.userCode}</span>{' '}
                            <span className="font-medium text-slate-600">• {style.label}</span>
                          </p>
                          <p className="text-[11px] font-medium text-slate-800 truncate">
                            {user.fullName}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {getUserScopeLabel(user, zoneMap, lineMap)}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
