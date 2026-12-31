import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  User as UserIcon,
  UserCheck,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { InstallAppButton } from '@/components/InstallAppButton';
import type { RoleCode, User } from '@/types/domain';
import { cn } from '@/lib/utils';

type FilterTab = 'ALL' | 'ADMIN' | 'INCHARGE' | 'SUPERIOR';

/** Official Aditya Birla Lifestyle Brands Logo Badge */
const OfficialBrandLogo: React.FC<{ variant?: 'hero' | 'sidebar' }> = ({ variant = 'hero' }) => {
  if (variant === 'sidebar') {
    return (
      <div className="w-full rounded-xl bg-white px-3 py-2 shadow-sm ring-1 ring-white/20 flex items-center justify-center">
        <img
          src="/logo.png"
          alt="Aditya Birla Lifestyle Brands"
          className="h-11 w-auto max-w-full object-contain"
        />
      </div>
    );
  }
  return (
    <div className="rounded-2xl bg-white px-5 py-4 sm:px-6 sm:py-5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.45)] ring-1 ring-white/40 inline-flex items-center justify-center">
      <img
        src="/logo.png"
        alt="Aditya Birla Lifestyle Brands"
        className="h-24 sm:h-28 lg:h-36 w-auto max-w-full object-contain select-none"
      />
    </div>
  );
};

function getUserScopeLabel(
  user: User,
  zoneMap: Map<string, string>,
  lineMap: Map<string, string>,
): string {
  if (user.roleCode === 'ADMIN') return 'All Zones & Lines • Full Access';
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
  const { db, login, pushToast, syncState } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [directoryOpen, setDirectoryOpen] = useState(true);
  const passwordInputRef = useRef<HTMLInputElement>(null);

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
      // Hint browser password manager (Chrome/Edge) to offer saving ID + password for autofill suggestions
      try {
        const win = window as any;
        if (win.PasswordCredential && navigator.credentials?.store) {
          const cred = new win.PasswordCredential({
            id: user.userCode,
            password,
            name: user.fullName,
          });
          void navigator.credentials.store(cred).catch(() => {});
        }
      } catch {
        // Ignore on browsers without Credential Management API
      }
      pushToast({
        type: 'success',
        title: `Welcome back, ${user.fullName}`,
        description: `Signed in with ${user.roleCode} workspace access.`,
      });
    } catch (err: any) {
      setError(err.message || 'Sign-in failed.');
    }
  };

  // Only fill the User ID — NEVER auto-login or auto-fill the password
  const selectUserId = (user: User) => {
    setIdentifier(user.userCode);
    setPassword('');
    setError('');
    window.requestAnimationFrame(() => {
      passwordInputRef.current?.focus();
    });
  };

  const getRoleStyle = (user: User) => {
    if (user.roleCode === 'ADMIN') {
      return {
        label: 'Main Admin',
        icon: ShieldCheck,
        tone: 'border-navy-200 bg-white hover:border-navy-700 hover:bg-navy-50/70',
        badge: 'bg-navy-900 text-white',
      };
    }
    if (user.roleCode === 'INCHARGE') {
      return {
        label: 'Zone In-charge',
        icon: ClipboardCheck,
        tone: 'border-emerald-200 bg-white hover:border-emerald-500 hover:bg-emerald-50/60',
        badge: 'bg-emerald-600 text-white',
      };
    }
    if (user.accessLevel === 'VIEW_ONLY') {
      return {
        label: 'View Only',
        icon: Eye,
        tone: 'border-slate-200 bg-white hover:border-slate-500 hover:bg-slate-50',
        badge: 'bg-slate-500 text-white',
      };
    }
    return {
      label: 'Line Supervisor',
      icon: UserCheck,
      tone: 'border-blue-200 bg-white hover:border-blue-500 hover:bg-blue-50/60',
      badge: 'bg-blue-600 text-white',
    };
  };

  return (
    <div className="min-h-[100dvh] bg-[#F1F5F9] flex flex-col lg:flex-row">
      {/* ================================================================
          OFFICIAL CORPORATE BRAND PANEL (Large Centered Logo)
         ================================================================ */}
      <div
        className="lg:w-[44%] xl:w-[45%] bg-[#08172E] text-white relative overflow-hidden shrink-0 flex flex-col justify-between px-6 pb-6 pt-[max(1.75rem,env(safe-area-inset-top))] sm:px-8 sm:py-8 lg:p-12"
        style={{
          backgroundImage:
            'radial-gradient(rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(145deg, #061224 0%, #0B1F3A 55%, #12315A 100%)',
          backgroundSize: '24px 24px, 100% 100%',
        }}
      >
        {/* Subtle corporate crimson/amber accent rule */}
        <div className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-[#8B0000] via-[#F59E0B] to-[#C8102E] lg:hidden" />

        {/* Top Official Division Tag (desktop) */}
        <div className="hidden lg:flex items-center justify-between relative z-10">
          <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300/95">
            Aditya Birla Lifestyle Brands
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live System
          </span>
        </div>

        {/* Center Hero Official Logo + Wordmark */}
        <div className="relative z-10 flex flex-col items-center lg:items-start text-center lg:text-left lg:my-auto">
          <OfficialBrandLogo variant="hero" />

          <h1 className="mt-4 lg:mt-6 text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-white leading-tight">
            Hourly Production Management
          </h1>
          <p className="mt-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
            Industrial Operations Portal
          </p>

          <p className="hidden lg:block mt-6 text-sm xl:text-base text-slate-300 max-w-md leading-relaxed">
            Official hourly manufacturing execution platform for zone-wise production totals,
            automated target balancing, mandatory drop-reason auditing, and real-time multi-device monitoring.
          </p>

          {/* Compact Operational Pillars */}
          <div className="mt-5 lg:mt-8 grid grid-cols-3 gap-2.5 sm:gap-3 w-full max-w-sm lg:max-w-md">
            <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5 lg:p-3.5 text-center lg:text-left backdrop-blur-sm">
              <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white tabular-nums leading-none">
                {db.productionLines.length}
              </p>
              <p className="text-[10px] lg:text-xs text-slate-300 mt-1 font-medium uppercase tracking-wider">
                Lines
              </p>
            </div>
            <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5 lg:p-3.5 text-center lg:text-left backdrop-blur-sm">
              <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white tabular-nums leading-none">
                {db.zones.length}
              </p>
              <p className="text-[10px] lg:text-xs text-slate-300 mt-1 font-medium uppercase tracking-wider">
                Zones
              </p>
            </div>
            <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5 lg:p-3.5 text-center lg:text-left backdrop-blur-sm">
              <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white tabular-nums leading-none">
                {activeUsers.length}
              </p>
              <p className="text-[10px] lg:text-xs text-slate-300 mt-1 font-medium uppercase tracking-wider">
                Logins
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Official Compliance Footer (desktop) */}
        <div className="hidden lg:flex items-center justify-between pt-6 border-t border-white/10 relative z-10 text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
            Role-Based Access Control • Audit Logged
          </span>
          <span className="font-mono text-slate-500">v2.0 • lea-production</span>
        </div>
      </div>

      {/* ================================================================
          OFFICIAL SIGN-IN PORTAL + ALL LOGIN IDS
         ================================================================ */}
      <div className="flex-1 flex flex-col justify-center items-center px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        <div className="w-full max-w-xl space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_12px_36px_-12px_rgba(11,31,58,0.14)] overflow-hidden">
            {/* Official Form Header Bar */}
            <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-navy-700">
                  <Lock className="h-3.5 w-3.5" />
                  Authorized Portal Access
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-navy-900 mt-0.5 tracking-tight">
                  Sign in to continue
                </h2>
              </div>
              <span
                title={syncState.errorMessage || `Project: ${syncState.projectId}`}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold shrink-0',
                  syncState.status === 'live'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : syncState.status === 'error'
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-slate-100 border-slate-200 text-slate-600',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    syncState.status === 'live'
                      ? 'bg-emerald-500 animate-pulse'
                      : syncState.status === 'error'
                        ? 'bg-amber-500'
                        : 'bg-slate-400 animate-pulse',
                  )}
                />
                {syncState.status === 'live'
                  ? 'DB Live'
                  : syncState.status === 'error'
                    ? 'Local Cache'
                    : 'Connecting…'}
              </span>
            </div>

            <div className="p-6">
              <form onSubmit={handleSubmit} autoComplete="on" className="space-y-4">
                {error && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-semibold text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label-text" htmlFor="login-id">
                      User ID or Email
                    </label>
                    <div className="relative">
                      <UserIcon className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-id"
                        name="username"
                        type="text"
                        required
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        className="input-field pl-9 min-h-[44px] font-medium"
                        placeholder="Enter User ID or Email"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="label-text" htmlFor="login-password">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={passwordInputRef}
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="input-field pl-9 pr-10 min-h-[44px] font-medium"
                        placeholder="Enter password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-navy-900"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full min-h-[46px] text-sm font-semibold tracking-wide rounded-xl shadow-sm"
                >
                  Sign In to Dashboard
                  <ArrowRight className="h-4 w-4" />
                </button>
                <InstallAppButton className="w-full" />
              </form>
            </div>

            {/* Official Quick Login Directory (All 20 IDs, Collapsible & Filterable) */}
            <div className="border-t border-slate-200 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setDirectoryOpen((v) => !v)}
                className="w-full px-6 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-navy-900">
                    Authorized Account Directory
                  </span>
                  <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                    {activeUsers.length}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="hidden sm:inline text-[10px] font-medium text-slate-500">
                    Tap to select ID only
                  </span>
                  {directoryOpen ? (
                    <ChevronUp className="h-4 w-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  )}
                </div>
              </button>

              {directoryOpen && (
                <div className="px-4 sm:px-6 pb-5 space-y-3">
                  {/* Role Filter Pills */}
                  <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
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
                            ? 'bg-navy-900 text-white shadow-sm'
                            : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300',
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Mobile-Friendly Scrollable Grid of Every Login ID */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-0.5">
                    {filteredUsers.map((user) => {
                      const style = getRoleStyle(user);
                      const Icon = style.icon;
                      return (
                        <button
                          key={user.id}
                          type="button"
                          onClick={() => selectUserId(user)}
                          title={`Fill User ID ${user.userCode} (password required)`}
                          className={cn(
                            'w-full text-left rounded-xl border p-2.5 transition-all flex items-center justify-between gap-2 active:scale-[0.99] shadow-sm',
                            identifier.trim().toLowerCase() === user.userCode.toLowerCase()
                              ? 'ring-2 ring-navy-700/40 border-navy-700 bg-navy-50/60'
                              : style.tone,
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 border border-slate-200 text-navy-900">
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-xs font-extrabold text-navy-900">
                                  {user.userCode}
                                </span>
                                <span
                                  className={cn(
                                    'rounded px-1.5 py-0 text-[9px] font-bold uppercase tracking-wide',
                                    style.badge,
                                  )}
                                >
                                  {style.label}
                                </span>
                              </div>
                              <p className="text-[11px] font-semibold text-slate-800 truncate mt-0.5">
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
              )}
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-500">
            © {new Date().getFullYear()} Aditya Birla Lifestyle Brands • Hourly Production Management System
          </p>
        </div>
      </div>
    </div>
  );
};
