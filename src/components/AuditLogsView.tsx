import React, { useMemo, useState } from 'react';
import { Lock, Search, ShieldCheck } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { formatDateTime } from '@/lib/calculations';
import { SectionHeader } from './ui';

export const AuditLogsView: React.FC = () => {
  const { db } = useApp();
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  const uniqueActions = useMemo(
    () => Array.from(new Set(db.auditLogs.map((a) => a.action))).sort(),
    [db.auditLogs],
  );

  const filtered = useMemo(() => {
    return db.auditLogs.filter((entry) => {
      if (actionFilter !== 'ALL' && entry.action !== actionFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        entry.actorName.toLowerCase().includes(q) ||
        entry.actorCode.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.entityId.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q)
      );
    });
  }, [db.auditLogs, actionFilter, search]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Immutable Audit History"
        subtitle="Append-only security trail of logins, permission changes, submissions, approvals, rejections, and overrides."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-100 px-3 py-1.5 text-xs font-semibold text-navy-900">
            <Lock className="h-3.5 w-3.5" />
            Protected • Delete Disabled
          </span>
        }
      />

      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by user, action, entity ID, or description..."
            className="input-field pl-9"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="input-field sm:w-56"
        >
          <option value="ALL">All Actions</option>
          {uniqueActions.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Timestamp</th>
                <th className="table-th">Actor</th>
                <th className="table-th">Action</th>
                <th className="table-th">Entity</th>
                <th className="table-th">Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/70">
                  <td className="table-td text-xs text-slate-500 tabular-nums">
                    {formatDateTime(entry.createdAt)}
                  </td>
                  <td className="table-td">
                    <p className="text-xs font-semibold text-navy-900">{entry.actorName}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {entry.actorCode} • {entry.actorRole}
                    </p>
                  </td>
                  <td className="table-td">
                    <span className="inline-flex items-center gap-1 rounded bg-navy-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-navy-900">
                      <ShieldCheck className="h-3 w-3" />
                      {entry.action}
                    </span>
                  </td>
                  <td className="table-td text-xs font-mono text-slate-600">
                    {entry.entityType}: {entry.entityId}
                  </td>
                  <td className="table-td text-xs text-slate-700 whitespace-normal max-w-md">
                    {entry.details}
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
