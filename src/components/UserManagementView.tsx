import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  Power,
  Search,
  UserCog,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  createUser,
  resetUserPassword,
  toggleUserActive,
  updateUser,
} from '@/services/dataService';
import type { AccessLevel, RoleCode, User } from '@/types/domain';
import { formatDateTime } from '@/lib/calculations';
import { ROLE_LABELS } from '@/lib/utils';
import { ConfirmDialog, Modal, SectionHeader } from './ui';

export const UserManagementView: React.FC = () => {
  const { db, currentUser, pushToast, refresh } = useApp();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userCode, setUserCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [roleCode, setRoleCode] = useState<RoleCode>('SUPERIOR');
  const [accessLevel, setAccessLevel] = useState<AccessLevel>('VIEW_EDIT');
  const [canApprove, setCanApprove] = useState(false);
  const [assignedLineIds, setAssignedLineIds] = useState<string[]>([]);
  const [assignedZoneIds, setAssignedZoneIds] = useState<string[]>([]);

  // Password display dialog
  const [tempCreds, setTempCreds] = useState<{ userCode: string; fullName: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Deactivate confirmation
  const [toggleTarget, setToggleTarget] = useState<User | null>(null);

  const filteredUsers = useMemo(() => {
    return db.users.filter((u) => {
      if (roleFilter !== 'ALL' && u.roleCode !== roleFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        u.userCode.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [db.users, roleFilter, search]);

  if (!currentUser) return null;

  const openCreateModal = () => {
    setEditingUser(null);
    const maxLsNum = db.users.reduce((max, u) => {
      const m = /^LS-(\d+)$/i.exec(u.userCode.trim());
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    setUserCode(`LS-${String(maxLsNum + 1).padStart(3, '0')}`);
    setFullName('');
    setEmail('');
    setRoleCode('SUPERIOR');
    setAccessLevel('VIEW_EDIT');
    setCanApprove(false);
    setAssignedLineIds([db.productionLines[0]?.id].filter(Boolean));
    setAssignedZoneIds([db.zones[0]?.id].filter(Boolean));
    setModalOpen(true);
  };

  const openEditModal = (u: User) => {
    setEditingUser(u);
    setUserCode(u.userCode);
    setFullName(u.fullName);
    setEmail(u.email);
    setRoleCode(u.roleCode);
    setAccessLevel(u.accessLevel);
    setCanApprove(u.canApprove);
    setAssignedLineIds([...u.assignedLineIds]);
    setAssignedZoneIds([...(u.assignedZoneIds || [])]);
    setModalOpen(true);
  };

  const toggleZoneSelection = (zId: string) => {
    setAssignedZoneIds((prev) =>
      prev.includes(zId) ? prev.filter((id) => id !== zId) : [...prev, zId],
    );
  };

  const toggleLineSelection = (lineId: string) => {
    setAssignedLineIds((prev) =>
      prev.includes(lineId) ? prev.filter((id) => id !== lineId) : [...prev, lineId],
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingUser) {
        updateUser(currentUser.id, editingUser.id, {
          fullName,
          email,
          roleCode,
          accessLevel,
          canApprove: roleCode === 'SUPERIOR' ? false : canApprove,
          assignedLineIds,
          assignedZoneIds: roleCode === 'INCHARGE' ? assignedZoneIds : undefined,
        });
        pushToast({ type: 'success', title: 'User permissions updated', description: `${editingUser.userCode} saved.` });
      } else {
        const res = createUser(currentUser.id, {
          userCode,
          fullName,
          email,
          roleCode,
          accessLevel,
          canApprove: roleCode === 'SUPERIOR' ? false : canApprove,
          assignedLineIds,
          assignedZoneIds: roleCode === 'INCHARGE' ? assignedZoneIds : undefined,
        });
        setTempCreds({ userCode: res.user.userCode, fullName: res.user.fullName, password: res.tempPassword });
        pushToast({ type: 'success', title: 'Account created', description: `Temporary password generated for ${res.user.userCode}.` });
      }
      setModalOpen(false);
      refresh();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Operation failed', description: err.message });
    }
  };

  const handleResetPassword = (u: User) => {
    try {
      const res = resetUserPassword(currentUser.id, u.id);
      setTempCreds({ userCode: u.userCode, fullName: u.fullName, password: res.tempPassword });
      setCopied(false);
      refresh();
      pushToast({ type: 'info', title: 'Password reset', description: `Generated temporary password for ${u.userCode}.` });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Reset failed', description: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="User Management & Permissions"
        subtitle="Create individual Line Superior and Production In-charge accounts, assign lines, enforce View Only vs View & Edit, and issue temporary passwords."
        actions={
          <button type="button" onClick={openCreateModal} className="btn-primary">
            <Plus className="h-4 w-4" />
            Create User Account
          </button>
        }
      />

      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by User ID, employee name, or email..."
            className="input-field pl-9"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="input-field sm:w-52"
        >
          <option value="ALL">All Roles</option>
          <option value="ADMIN">Main Admin</option>
          <option value="INCHARGE">Zone In-charge</option>
          <option value="SUPERIOR">Line Supervisor</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">User ID &amp; Employee</th>
                <th className="table-th">Role</th>
                <th className="table-th">Assigned Production Lines</th>
                <th className="table-th">Permissions</th>
                <th className="table-th">Account Status</th>
                <th className="table-th">Last Login</th>
                <th className="table-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const lineNames =
                  u.roleCode === 'ADMIN'
                    ? ['All Lines']
                    : u.assignedLineIds
                        .map((id) => db.productionLines.find((l) => l.id === id)?.name)
                        .filter(Boolean);
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="table-td">
                      <p className="font-semibold text-navy-900">{u.fullName}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700">{u.userCode}</span> • {u.email}
                      </p>
                    </td>
                    <td className="table-td">
                      <span className="rounded-full bg-navy-100 px-2.5 py-0.5 text-xs font-semibold text-navy-900">
                        {ROLE_LABELS[u.roleCode]}
                      </span>
                    </td>
                    <td className="table-td whitespace-normal max-w-[240px]">
                      {u.roleCode === 'INCHARGE' && u.assignedZoneIds && u.assignedZoneIds.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-1">
                          {u.assignedZoneIds.map((zid) => {
                            const z = db.zones.find((item) => item.id === zid);
                            return z ? (
                              <span
                                key={zid}
                                className="rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-bold text-white"
                              >
                                {z.zoneCode}
                              </span>
                            ) : null;
                          })}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {lineNames.length === 0 ? (
                          <span className="text-xs text-slate-400">None</span>
                        ) : (
                          lineNames.map((n) => (
                            <span
                              key={n}
                              className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                            >
                              {n}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="table-td">
                      <div className="flex flex-wrap gap-1">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            u.accessLevel === 'VIEW_EDIT'
                              ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20'
                              : 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20'
                          }`}
                        >
                          {u.accessLevel === 'VIEW_EDIT' ? 'View & Edit' : 'View Only'}
                        </span>
                        {u.canApprove && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            Approver
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="table-td">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${u.isActive ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="table-td text-xs text-slate-500">{formatDateTime(u.lastLoginAt)}</td>
                    <td className="table-td text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="btn-secondary px-2.5 py-1.5 text-xs"
                          title="Edit permissions & line assignment"
                        >
                          <UserCog className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetPassword(u)}
                          className="btn-secondary px-2.5 py-1.5 text-xs"
                          title="Generate temporary password"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => setToggleTarget(u)}
                            className={`inline-flex items-center justify-center rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              u.isActive
                                ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                            title={u.isActive ? 'Deactivate account' : 'Activate account'}
                          >
                            <Power className="h-3.5 w-3.5" />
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

      {/* Create / Edit User Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingUser ? `Edit User — ${editingUser.userCode}` : 'Create New User Account'}
        subtitle="Configure role, line scoping, View Only vs View & Edit permissions, and approval authority."
        size="lg"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="user-form" className="btn-primary">
              {editingUser ? 'Save Changes' : 'Create & Generate Temp Password'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label-text">User ID</label>
              <input
                type="text"
                required
                disabled={Boolean(editingUser)}
                value={userCode}
                onChange={(e) => setUserCode(e.target.value)}
                placeholder="e.g. LS-006"
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="label-text">Employee Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Role</label>
              <select
                value={roleCode}
                onChange={(e) => {
                  const r = e.target.value as RoleCode;
                  setRoleCode(r);
                  if (r === 'SUPERIOR') {
                    setCanApprove(false);
                    setAssignedLineIds((prev) =>
                      prev.length > 0 ? [prev[0]] : [db.productionLines[0]?.id].filter(Boolean),
                    );
                  }
                  if (r === 'INCHARGE') setCanApprove(true);
                  if (r === 'ADMIN') {
                    setAccessLevel('VIEW_EDIT');
                    setCanApprove(true);
                  }
                }}
                className="input-field"
              >
                <option value="SUPERIOR">Line Supervisor</option>
                <option value="INCHARGE">Zone In-charge</option>
                <option value="ADMIN">Main Admin</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="label-text">Access Permission Level</label>
              <select
                value={accessLevel}
                disabled={roleCode === 'ADMIN'}
                onChange={(e) => setAccessLevel(e.target.value as AccessLevel)}
                className="input-field"
              >
                <option value="VIEW_EDIT">View &amp; Edit</option>
                <option value="VIEW_ONLY">View Only (no editing or submission)</option>
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 w-full cursor-pointer">
                <input
                  type="checkbox"
                  disabled={roleCode === 'SUPERIOR' || roleCode === 'ADMIN'}
                  checked={roleCode === 'ADMIN' ? true : canApprove}
                  onChange={(e) => setCanApprove(e.target.checked)}
                  className="rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                />
                <span className="text-xs font-semibold text-navy-900">
                  Grant Approval Permission
                </span>
              </label>
            </div>
          </div>

          {roleCode === 'INCHARGE' && (
            <div>
              <label className="label-text">
                Assigned Zone(s) (All Lines in Selected Zone Auto-Included)
              </label>
              {db.zones.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
                  No Zones added yet — you can still create this Zone In-charge account now and assign their Zone later after adding Zones in <strong>Production Lines</strong>.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {db.zones.map((z) => {
                    const checked = assignedZoneIds.includes(z.id);
                    const zLines = db.productionLines.filter((l) => l.zoneId === z.id);
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => toggleZoneSelection(z.id)}
                        className={`rounded-lg border px-3 py-2.5 text-left text-xs transition-colors flex items-start gap-2 ${
                          checked
                            ? 'border-navy-700 bg-navy-50 text-navy-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded border flex items-center justify-center ${
                            checked ? 'border-navy-900 bg-navy-900' : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <span className="h-1.5 w-1.5 rounded-sm bg-white" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-bold">{z.zoneCode} — {z.name}</span>
                          <span className="block text-[10px] opacity-75">
                            Lines: {zLines.map((l) => l.name).join(', ') || 'None yet'}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {roleCode === 'SUPERIOR' && (
            <div>
              <label className="label-text">
                Assigned Specific Production Line (1 Line Only)
              </label>
              <p className="text-[11px] text-slate-500 mb-2">
                Each Line Supervisor is scoped strictly to one designated production line and cannot access any other line.
              </p>
              {db.productionLines.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
                  No Production Lines added yet — you can still create this Line Supervisor account now and assign their specific line later after adding lines in <strong>Production Lines</strong>.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {db.productionLines.map((line) => {
                    const checked = assignedLineIds.includes(line.id);
                    return (
                      <button
                        key={line.id}
                        type="button"
                        onClick={() => setAssignedLineIds([line.id])}
                        className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors flex items-center gap-2 ${
                          checked
                            ? 'border-navy-700 bg-navy-50 text-navy-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`h-3.5 w-3.5 shrink-0 border flex items-center justify-center rounded-full ${
                            checked ? 'border-navy-900 bg-navy-900' : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate">{line.name}</span>
                          <span className="block text-[10px] opacity-70">{line.lineCode}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </form>
      </Modal>

      {/* Temp Password Modal */}
      <Modal
        open={Boolean(tempCreds)}
        onClose={() => setTempCreds(null)}
        title="Temporary Password Generated"
        subtitle="Share securely with the employee. They will be prompted to change it upon sign-in."
        size="sm"
        footer={
          <button type="button" className="btn-primary" onClick={() => setTempCreds(null)}>
            Done
          </button>
        }
      >
        {tempCreds && (
          <div className="space-y-4">
            <div className="rounded-xl bg-navy-50 border border-navy-200 p-4 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">Employee</span>
                <span className="font-semibold text-navy-900">{tempCreds.fullName}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500">User ID</span>
                <span className="font-mono font-bold text-navy-900">{tempCreds.userCode}</span>
              </div>
              <div className="pt-2 border-t border-navy-200 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Temporary Password
                  </p>
                  <p className="font-mono text-base font-bold text-navy-900">{tempCreds.password}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(tempCreds.password);
                    setCopied(true);
                  }}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Activate / Deactivate Confirm */}
      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={() => {
          if (!toggleTarget) return;
          toggleUserActive(currentUser.id, toggleTarget.id);
          refresh();
          pushToast({
            type: 'info',
            title: `Account ${toggleTarget.isActive ? 'Deactivated' : 'Activated'}`,
            description: `${toggleTarget.fullName} (${toggleTarget.userCode}) updated.`,
          });
        }}
        title={`${toggleTarget?.isActive ? 'Deactivate' : 'Activate'} Account?`}
        description={`${toggleTarget?.fullName} (${toggleTarget?.userCode}) will ${
          toggleTarget?.isActive ? 'immediately lose access to sign in.' : 'regain access to assigned lines.'
        }`}
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        tone={toggleTarget?.isActive ? 'danger' : 'primary'}
      />
    </div>
  );
};
