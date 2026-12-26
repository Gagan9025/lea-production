import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Factory,
  Lock,
  ShieldCheck,
  UserCheck,
  ClipboardCheck,
  Eye,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';

const DEMO_ACCOUNTS = [
  {
    role: 'Main Admin',
    userCode: 'ADM-001',
    name: 'Arjun Mehta',
    note: 'Full control • Users, Lines, Shifts, Targets, Audit',
    icon: ShieldCheck,
    tone: 'border-navy-200 hover:border-navy-600 hover:bg-navy-50/70',
  },
  {
    role: 'Zone 1 In-charge',
    userCode: 'ZIC-001',
    name: 'Priya Nair',
    note: 'Lines 1–6 subtotals, drop reasons & Approvals',
    icon: ClipboardCheck,
    tone: 'border-emerald-200 hover:border-emerald-500 hover:bg-emerald-50/60',
  },
  {
    role: 'Zone 2 In-charge',
    userCode: 'ZIC-002',
    name: 'Vikram Singh',
    note: 'Lines 7–10 subtotals, drop reasons & Approvals',
    icon: ClipboardCheck,
    tone: 'border-teal-200 hover:border-teal-500 hover:bg-teal-50/60',
  },
  {
    role: 'Zone 3 In-charge',
    userCode: 'ZIC-003',
    name: 'Anitha Devi',
    note: 'Lines 11–15 subtotals, drop reasons & Approvals',
    icon: ClipboardCheck,
    tone: 'border-cyan-200 hover:border-cyan-500 hover:bg-cyan-50/60',
  },
  {
    role: 'Line Supervisor (Edit)',
    userCode: 'LS-001',
    name: 'Karthik Rao',
    note: 'Line 1 only • Enter & submit hourly production',
    icon: UserCheck,
    tone: 'border-blue-200 hover:border-blue-500 hover:bg-blue-50/60',
  },
  {
    role: 'Line Supervisor (View Only)',
    userCode: 'LS-016',
    name: 'Manoj Verma',
    note: 'Line 1 only • Read-only restricted access demo',
    icon: Eye,
    tone: 'border-slate-200 hover:border-slate-500 hover:bg-slate-50',
  },
];

export const LoginPage: React.FC = () => {
  const { db, login, pushToast } = useApp();
  const [identifier, setIdentifier] = useState('ADM-001');
  const [password, setPassword] = useState('Password@123');
  const [error, setError] = useState('');

  const availableQuickAccounts = DEMO_ACCOUNTS.filter((acc) =>
    db.users.some((u) => u.userCode === acc.userCode && u.isActive),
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

  const quickLogin = (userCode: string) => {
    setIdentifier(userCode);
    setPassword('Password@123');
    setError('');
    try {
      const user = login(userCode, 'Password@123');
      pushToast({
        type: 'success',
        title: `Signed in as ${user.fullName}`,
        description: `${user.userCode} • ${user.accessLevel === 'VIEW_ONLY' ? 'View Only' : 'View & Edit'}`,
      });
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen bg-navy-950 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-[48%] bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white p-8 sm:p-12 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-24 -right-24 h-80 w-80 rounded-full bg-white/5 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-blue-400/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-navy-900 shadow-lg">
            <Factory className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">ProdTrack Industrial</h1>
            <p className="text-xs text-slate-300">Hourly Production Management System</p>
          </div>
        </div>

        <div className="relative z-10 my-10 lg:my-0">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-slate-100">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Firebase Cloud Firestore Connected • lea-production
          </span>
          <h2 className="mt-5 text-3xl sm:text-4xl font-extrabold leading-tight tracking-tight">
            Real-Time Floor Visibility.
            <br />
            <span className="text-sky-300">Zero Unexplained Shortages.</span>
          </h2>
          <p className="mt-4 text-sm sm:text-base text-slate-300 max-w-md leading-relaxed">
            Manage multi-line hourly targets, enforce mandatory shortage reporting, route submissions
            through authorized approval queues, and export boardroom-ready Excel &amp; PDF reports.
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
              <p className="text-2xl font-bold tabular-nums">3</p>
              <p className="text-xs text-slate-300 mt-0.5">Role Portals</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          Powered by live Firebase Cloud Firestore (lea-production) with real-time dashboard sync.
        </div>
      </div>

      {/* Right Sign-in Card */}
      <div className="flex-1 bg-navy-50 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="card p-7 sm:p-8 shadow-elevated">
            <div className="flex items-center gap-2 text-navy-900 mb-1">
              <Lock className="h-4 w-4 text-navy-700" />
              <span className="text-xs font-bold uppercase tracking-wider text-navy-700">
                Secure Role Sign-In
              </span>
            </div>
            <h3 className="text-2xl font-bold text-navy-900">Sign in to your account</h3>
            <p className="text-sm text-slate-500 mt-1">
              Enter your assigned User ID or corporate email address.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {error && (
                <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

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
                  className="input-field"
                  placeholder="e.g. ADM-001 or admin@prodtrack.local"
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
                  className="input-field"
                  placeholder="Enter password"
                />
              </div>

              <button type="submit" className="btn-primary w-full py-2.5">
                Sign In
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Quick Sign-In (only shows active accounts in DB) */}
            <div className="mt-7 pt-6 border-t border-slate-200">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Demo Login IDs
                </p>
                <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-600">
                  Password@123
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {availableQuickAccounts.map((acc) => {
                  const Icon = acc.icon;
                  return (
                    <button
                      key={acc.userCode}
                      type="button"
                      onClick={() => quickLogin(acc.userCode)}
                      className={`w-full text-left rounded-xl border p-3 transition-all flex items-center justify-between gap-3 ${acc.tone}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-navy-900">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-navy-900 truncate">
                            {acc.role}{' '}
                            <span className="font-mono font-semibold text-slate-500">
                              ({acc.userCode})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{acc.note}</p>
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
