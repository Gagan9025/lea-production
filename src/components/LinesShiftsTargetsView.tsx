import React, { useMemo, useState } from 'react';
import { Calculator, Clock, Edit3, Plus, Power, Save, Trash2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  assignLineSupervisor,
  createProductionLine,
  createZone,
  saveShift,
  updateProductionLine,
  upsertDailyTarget,
} from '@/services/dataService';
import type { AllocationMode, ProductionLine, Shift, ShiftHourSlot } from '@/types/domain';
import {
  buildOvertimeSlots,
  calculateHourlyTargets,
  formatNumber,
  formatTime12h,
  round3,
} from '@/lib/calculations';
import { Modal, SectionHeader } from './ui';

/* ========================================================================
   1. PRODUCTION LINES MANAGEMENT
   ======================================================================== */
export const LinesManagementView: React.FC = () => {
  const { db, currentUser, pushToast, refresh } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductionLine | null>(null);
  const [lineCode, setLineCode] = useState('');
  const [name, setName] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [department, setDepartment] = useState('');
  const [description, setDescription] = useState('');
  const [capacity, setCapacity] = useState('90');

  // Zone creation modal state
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [zoneCode, setZoneCode] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [zoneDesc, setZoneDesc] = useState('');

  if (!currentUser) return null;

  const openCreate = () => {
    setEditing(null);
    const maxLineNum = db.productionLines.reduce((max, l) => {
      const m = /^LINE-(\d+)$/i.exec(l.lineCode.trim());
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const nextNum = maxLineNum + 1;
    setLineCode(`LINE-${String(nextNum).padStart(2, '0')}`);
    setName(`Line ${nextNum}`);
    setZoneId(db.zones[0]?.id || '');
    setDepartment('Production Floor');
    setDescription('');
    setCapacity('100');
    setModalOpen(true);
  };

  const openEdit = (line: ProductionLine) => {
    setEditing(line);
    setLineCode(line.lineCode);
    setName(line.name);
    setZoneId(line.zoneId || db.zones[0]?.id || '');
    setDepartment(line.department);
    setDescription(line.description);
    setCapacity(String(line.capacityPerHour));
    setModalOpen(true);
  };

  const handleCreateZone = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      createZone(currentUser.id, { zoneCode, name: zoneName, description: zoneDesc });
      pushToast({ type: 'success', title: 'Zone created', description: `${zoneName} is ready for line & in-charge assignment.` });
      setZoneModalOpen(false);
      setZoneCode('');
      setZoneName('');
      setZoneDesc('');
      refresh();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Failed to create zone', description: err.message });
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneId && db.zones.length === 0) {
      pushToast({ type: 'error', title: 'Create a Zone first', description: 'Click "+ Add Zone" before adding a production line.' });
      return;
    }
    try {
      if (editing) {
        updateProductionLine(currentUser.id, editing.id, {
          name,
          zoneId,
          department,
          description,
          capacityPerHour: Number(capacity),
        });
        pushToast({ type: 'success', title: 'Production line updated' });
      } else {
        createProductionLine(currentUser.id, {
          lineCode,
          name,
          zoneId,
          department,
          description,
          capacityPerHour: Number(capacity),
        });
        pushToast({ type: 'success', title: 'Production line created', description: `${name} is now available across targets & user assignments.` });
      }
      setModalOpen(false);
      refresh();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Error', description: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Zones & Production Lines"
        subtitle="Group lines into Zones (for Zone In-charge totals) and assign a dedicated Line Supervisor to each line."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setZoneCode(`ZONE-${db.zones.length + 1}`);
                setZoneName(`Zone ${db.zones.length + 1}`);
                setZoneDesc('');
                setZoneModalOpen(true);
              }}
              className="btn-secondary"
            >
              <Plus className="h-4 w-4" />
              Add Zone
            </button>
            <button type="button" onClick={openCreate} className="btn-primary">
              <Plus className="h-4 w-4" />
              Add Production Line
            </button>
          </>
        }
      />

      {/* Zone Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {db.zones.map((z) => {
          const zLines = db.productionLines.filter((l) => l.zoneId === z.id);
          const zIncharge = db.users.find(
            (u) => u.roleCode === 'INCHARGE' && u.assignedZoneIds?.includes(z.id),
          );
          return (
            <div key={z.id} className="card px-4 py-3.5 bg-navy-900 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded">
                  {z.zoneCode}
                </span>
                <span className="text-[11px] text-slate-300">{zLines.length} Line(s)</span>
              </div>
              <p className="text-sm font-bold mt-1.5">{z.name}</p>
              <p className="text-xs text-slate-300 mt-1">
                In-charge:{' '}
                <strong className="text-white">
                  {zIncharge ? `${zIncharge.fullName} (${zIncharge.userCode})` : 'Unassigned'}
                </strong>
              </p>
              <p className="text-[11px] text-slate-400 mt-1 truncate">
                {zLines.map((l) => l.name).join(', ') || 'No lines yet'}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {db.productionLines.map((line) => {
          const allSuperiors = db.users.filter((u) => u.roleCode === 'SUPERIOR' && u.isActive);
          const primarySupervisor = allSuperiors.find(
            (u) => u.accessLevel === 'VIEW_EDIT' && u.assignedLineIds[0] === line.id,
          );
          const assignedUsers = db.users.filter(
            (u) => u.roleCode !== 'ADMIN' && u.assignedLineIds.includes(line.id),
          );
          return (
            <div key={line.id} className="card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-navy-700 bg-navy-100 px-2 py-0.5 rounded">
                      {line.lineCode}
                    </span>
                    <h3 className="text-lg font-bold text-navy-900 mt-1.5">{line.name}</h3>
                    <p className="text-xs text-slate-500">{line.department}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      line.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {line.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
                {line.description && (
                  <p className="text-xs text-slate-600 mt-3 leading-relaxed">{line.description}</p>
                )}

                <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Assigned Zone
                    </label>
                    <select
                      value={line.zoneId || ''}
                      onChange={(e) => {
                        updateProductionLine(currentUser.id, line.id, { zoneId: e.target.value });
                        refresh();
                        pushToast({ type: 'success', title: `${line.name} moved to new zone` });
                      }}
                      className="input-field py-1.5 text-xs font-semibold text-navy-900"
                    >
                      {db.zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.zoneCode} — {z.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Dedicated Line Supervisor
                    </label>
                    <select
                      value={primarySupervisor?.id || ''}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        try {
                          assignLineSupervisor(currentUser.id, line.id, e.target.value);
                          refresh();
                          const sup = allSuperiors.find((s) => s.id === e.target.value);
                          pushToast({
                            type: 'success',
                            title: 'Line Supervisor Assigned',
                            description: `${sup?.fullName} is now exclusively assigned to ${line.name}.`,
                          });
                        } catch (err: any) {
                          pushToast({ type: 'error', title: 'Assignment failed', description: err.message });
                        }
                      }}
                      className="input-field py-1.5 text-xs font-semibold text-navy-900"
                    >
                      <option value="">— Unassigned —</option>
                      {allSuperiors
                        .filter((s) => s.accessLevel === 'VIEW_EDIT')
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.fullName} ({s.userCode})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="text-slate-500">Capacity / Hr</span>
                  <span className="font-bold text-navy-900 tabular-nums">{line.capacityPerHour} units</span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="text-slate-500">Total Assigned Users</span>
                  <span className="font-semibold text-navy-900">{assignedUsers.length} users</span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button type="button" onClick={() => openEdit(line)} className="btn-secondary flex-1 py-1.5 text-xs">
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateProductionLine(currentUser.id, line.id, { isActive: !line.isActive });
                    refresh();
                    pushToast({ type: 'info', title: `${line.name} ${line.isActive ? 'deactivated' : 'activated'}` });
                  }}
                  className="btn-secondary py-1.5 px-3 text-xs"
                  title={line.isActive ? 'Deactivate' : 'Activate'}
                >
                  <Power className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Create Production Line'}
        size="md"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="line-form" className="btn-primary">
              Save Line
            </button>
          </>
        }
      >
        <form id="line-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-text">Line Code</label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={lineCode}
                onChange={(e) => setLineCode(e.target.value)}
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="label-text">Capacity / Hour</label>
              <input
                type="number"
                min="1"
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Line Name</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="label-text">Department / Plant Wing</label>
            <input
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Assigned Zone</label>
            <select
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value)}
              className="input-field"
              required
            >
              <option value="" disabled>
                {db.zones.length === 0 ? 'Create a Zone first…' : 'Select a Zone…'}
              </option>
              {db.zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.zoneCode} — {z.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-field"
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={zoneModalOpen}
        onClose={() => setZoneModalOpen(false)}
        title="Create Production Zone"
        subtitle="Lines inside a Zone roll up automatically to its assigned Zone In-charge."
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setZoneModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="zone-form" className="btn-primary">
              Create Zone
            </button>
          </>
        }
      >
        <form id="zone-form" onSubmit={handleCreateZone} className="space-y-4">
          <div>
            <label className="label-text">Zone Code</label>
            <input
              type="text"
              required
              value={zoneCode}
              onChange={(e) => setZoneCode(e.target.value)}
              className="input-field font-mono"
            />
          </div>
          <div>
            <label className="label-text">Zone Name</label>
            <input
              type="text"
              required
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              placeholder="e.g. Zone 4 — Packaging Wing"
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Description</label>
            <textarea
              rows={2}
              value={zoneDesc}
              onChange={(e) => setZoneDesc(e.target.value)}
              className="input-field"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};

/* ========================================================================
   2. SHIFT & WORKING HOURS CONFIGURATION
   ======================================================================== */
export const ShiftsConfigView: React.FC = () => {
  const { db, currentUser, pushToast, refresh } = useApp();
  const [editing, setEditing] = useState<Shift | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [shiftCode, setShiftCode] = useState('');
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('17:00');
  const [breakLabel, setBreakLabel] = useState('Lunch Break');
  const [breakStart, setBreakStart] = useState('12:30');
  const [breakEnd, setBreakEnd] = useState('13:00');
  const [isDefault, setIsDefault] = useState(false);
  const [slots, setSlots] = useState<ShiftHourSlot[]>([]);

  if (!currentUser) return null;

  const openEdit = (s: Shift) => {
    setEditing(s);
    setShiftCode(s.shiftCode);
    setName(s.name);
    setStartTime(s.startTime);
    setEndTime(s.endTime);
    setBreakLabel(s.breakLabel);
    setBreakStart(s.breakStart);
    setBreakEnd(s.breakEnd);
    setIsDefault(s.isDefault);
    setSlots(s.hourSlots.map((h) => ({ ...h })));
    setModalOpen(true);
  };

  const openCreate = () => {
    setEditing(null);
    setShiftCode(`STD-${String(db.shifts.length + 1).padStart(2, '0')}`);
    setName('Custom Schedule');
    setStartTime('08:30');
    setEndTime('17:00');
    setBreakLabel('Lunch Break');
    setBreakStart('12:30');
    setBreakEnd('13:00');
    setIsDefault(false);
    setSlots([
      { hourNo: 1, label: 'H1', startTime: '08:30', endTime: '09:30' },
      { hourNo: 2, label: 'H2', startTime: '09:30', endTime: '10:30' },
    ]);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      saveShift(currentUser.id, {
        id: editing?.id,
        shiftCode,
        name,
        startTime,
        endTime,
        breakLabel,
        breakStart,
        breakEnd,
        hourSlots: slots,
        isDefault,
      });
      pushToast({ type: 'success', title: 'Shift configuration saved' });
      setModalOpen(false);
      refresh();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Save failed', description: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Working Hours Configuration"
        subtitle="Single daily working schedule: 8:30 AM – 5:00 PM with Lunch 12:30 PM – 1:00 PM (H1–H4, Lunch, H5–H8)."
      />

      <div className="grid grid-cols-1 gap-5">
        {db.shifts.map((s) => (
          <div key={s.id} className="card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold bg-navy-100 text-navy-900 px-2 py-0.5 rounded">
                    {s.shiftCode}
                  </span>
                  {s.isDefault && (
                    <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[11px] font-semibold">
                      Default
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-navy-900 mt-1.5">{s.name}</h3>
                <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                  <Clock className="h-3.5 w-3.5" />
                  {formatTime12h(s.startTime)} – {formatTime12h(s.endTime)} • {s.breakLabel}:{' '}
                  {formatTime12h(s.breakStart)} – {formatTime12h(s.breakEnd)}
                </p>
              </div>
              <button type="button" onClick={() => openEdit(s)} className="btn-secondary px-3 py-1.5 text-xs">
                <Edit3 className="h-3.5 w-3.5" />
                Configure
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {s.hourSlots.map((slot) => (
                <div key={slot.hourNo} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
                  <p className="text-xs font-bold text-navy-900">{slot.label}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {slot.startTime}–{slot.endTime}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Configure ${editing.name}` : 'Create Shift'}
        size="lg"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="shift-form" className="btn-primary">
              Save Shift
            </button>
          </>
        }
      >
        <form id="shift-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label-text">Shift Code</label>
              <input type="text" required value={shiftCode} onChange={(e) => setShiftCode(e.target.value)} className="input-field font-mono" />
            </div>
            <div>
              <label className="label-text">Shift Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="label-text">Shift Start</label>
              <input type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="label-text">Shift End</label>
              <input type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="label-text">Break Label</label>
              <input type="text" value={breakLabel} onChange={(e) => setBreakLabel(e.target.value)} className="input-field" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label-text">Break Start</label>
                <input type="time" value={breakStart} onChange={(e) => setBreakStart(e.target.value)} className="input-field" />
              </div>
              <div>
                <label className="label-text">Break End</label>
                <input type="time" value={breakEnd} onChange={(e) => setBreakEnd(e.target.value)} className="input-field" />
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-navy-900">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="rounded" />
            Set as default active shift
          </label>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="label-text mb-0">Production Hour Slots ({slots.length})</label>
              <button
                type="button"
                onClick={() =>
                  setSlots((prev) => [
                    ...prev,
                    { hourNo: prev.length + 1, label: `H${prev.length + 1}`, startTime: '17:00', endTime: '18:00' },
                  ])
                }
                className="text-xs font-semibold text-navy-700 hover:underline"
              >
                + Add Hour Slot
              </button>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {slots.map((slot, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    className="input-field col-span-3 py-1.5 text-xs font-semibold"
                    value={slot.label}
                    onChange={(e) => {
                      const next = [...slots];
                      next[idx].label = e.target.value;
                      setSlots(next);
                    }}
                  />
                  <input
                    type="time"
                    className="input-field col-span-4 py-1.5 text-xs"
                    value={slot.startTime}
                    onChange={(e) => {
                      const next = [...slots];
                      next[idx].startTime = e.target.value;
                      setSlots(next);
                    }}
                  />
                  <input
                    type="time"
                    className="input-field col-span-4 py-1.5 text-xs"
                    value={slot.endTime}
                    onChange={(e) => {
                      const next = [...slots];
                      next[idx].endTime = e.target.value;
                      setSlots(next);
                    }}
                  />
                  <button
                    type="button"
                    disabled={slots.length <= 1}
                    onClick={() => setSlots(slots.filter((_, i) => i !== idx))}
                    className="col-span-1 flex justify-center text-rose-500 hover:text-rose-700 disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};

/* ========================================================================
   3. DAILY & HOURLY TARGET CONFIGURATION (705 / 8 -> 88x7 + 89 CALCULATOR)
   ======================================================================== */
export const TargetConfigView: React.FC = () => {
  const { db, currentUser, selectedDate, selectedShiftId, pushToast, refresh } = useApp();
  const [lineId, setLineId] = useState(db.productionLines[0]?.id || '');
  const [dailyTarget, setDailyTarget] = useState('705');
  const [otHours, setOtHours] = useState('0');
  const [otTarget, setOtTarget] = useState('0');
  const [mode, setMode] = useState<AllocationMode>('WHOLE_BALANCED');
  const [notes, setNotes] = useState('');

  const shift = db.shifts.find((s) => s.id === selectedShiftId) || db.shifts[0];
  const baseSlots = shift?.hourSlots || [];
  const shiftEndTime = shift?.endTime || '17:00';
  const activeLineId = db.productionLines.some((l) => l.id === lineId)
    ? lineId
    : db.productionLines[0]?.id || '';
  const existingTarget = shift
    ? db.dailyTargets.find(
        (dt) => dt.productionDate === selectedDate && dt.lineId === activeLineId && dt.shiftId === shift.id,
      )
    : undefined;

  const regularPreview = useMemo(
    () => calculateHourlyTargets(Number(dailyTarget) || 0, baseSlots, mode),
    [dailyTarget, baseSlots, mode],
  );
  const otHoursNum = Math.max(0, Math.min(8, Math.floor(Number(otHours) || 0)));
  const otTargetNum = otHoursNum > 0 ? Math.max(0, Number(otTarget) || 0) : 0;
  const otPreview = useMemo(() => {
    if (otHoursNum <= 0) return [];
    const regularCumEnd = regularPreview[regularPreview.length - 1]?.cumulativeTarget ?? 0;
    const slots = buildOvertimeSlots(shiftEndTime, baseSlots.length, otHoursNum);
    return calculateHourlyTargets(otTargetNum, slots, mode).map((s) => ({
      ...s,
      cumulativeTarget: round3(regularCumEnd + s.cumulativeTarget),
      isOvertime: true,
    }));
  }, [otHoursNum, otTargetNum, mode, shiftEndTime, baseSlots.length, regularPreview]);

  const preview = useMemo(() => [...regularPreview, ...otPreview], [regularPreview, otPreview]);
  const rawRate = baseSlots.length > 0 ? (Number(dailyTarget) || 0) / baseSlots.length : 0;
  const totalDistributed = round3(preview.reduce((s, h) => s + h.targetQty, 0));

  if (!currentUser || !shift) return null;

  if (db.productionLines.length === 0) {
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Production Target Configuration"
          subtitle="Automatically calculates balanced whole-unit or decimal hourly targets."
        />
        <div className="card p-10 text-center">
          <p className="text-sm font-bold text-navy-900">No production lines added yet</p>
          <p className="text-xs text-slate-500 mt-1">
            Go to <strong>Production Lines</strong> to create your Zone(s) and Line(s) first, then come back here to set daily &amp; hourly targets.
          </p>
        </div>
      </div>
    );
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      upsertDailyTarget(currentUser.id, {
        productionDate: selectedDate,
        lineId: activeLineId,
        shiftId: shift.id,
        dailyTarget: Number(dailyTarget),
        allocationMode: mode,
        otHours: otHoursNum,
        otTarget: otTargetNum,
        notes,
      });
      pushToast({
        type: 'success',
        title: otHoursNum > 0 ? 'Daily + Overtime (OT) targets saved' : 'Daily & hourly targets saved',
        description:
          otHoursNum > 0
            ? `${dailyTarget} regular + ${otTargetNum} OT (${otHoursNum} OT hr${otHoursNum > 1 ? 's' : ''}) assigned to this line.`
            : `Distributed ${dailyTarget} units across ${shift.hourSlots.length} hours (${mode}).`,
      });
      refresh();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Target save failed', description: err.message });
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Production Target Configuration"
        subtitle="Automatically calculates balanced whole-unit targets (e.g., 705 ÷ 8 → H1–H7 = 88, H8 = 89) or exact decimal hourly targets."
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <form onSubmit={handleSave} className="card p-5 space-y-4">
          <div className="flex items-center gap-2 text-navy-900">
            <Calculator className="h-4 w-4 text-navy-700" />
            <h3 className="text-sm font-bold">Configure Daily Target</h3>
          </div>

          <div>
            <label className="label-text">Production Line</label>
            <select
              value={lineId}
              onChange={(e) => {
                setLineId(e.target.value);
                const dt = db.dailyTargets.find(
                  (x) => x.productionDate === selectedDate && x.lineId === e.target.value && x.shiftId === shift.id,
                );
                if (dt) {
                  setDailyTarget(String(dt.dailyTarget));
                  setOtHours(String(dt.otHours || 0));
                  setOtTarget(String(dt.otTarget || 0));
                  setMode(dt.allocationMode);
                  setNotes(dt.notes);
                } else {
                  setOtHours('0');
                  setOtTarget('0');
                }
              }}
              className="input-field"
            >
              {db.productionLines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.lineCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label-text">Daily Production Target (Units)</label>
            <input
              type="number"
              min="0"
              step={mode === 'DECIMAL' ? '0.001' : '1'}
              required
              value={dailyTarget}
              onChange={(e) => setDailyTarget(e.target.value)}
              className="input-field text-lg font-bold tabular-nums"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Exact hourly average: <strong className="tabular-nums">{rawRate.toFixed(3)}</strong> units / hour ({shift.hourSlots.length} hours)
            </p>
          </div>

          <div>
            <label className="label-text">Target Distribution Mode</label>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => setMode('WHOLE_BALANCED')}
                className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                  mode === 'WHOLE_BALANCED'
                    ? 'border-navy-700 bg-navy-50 text-navy-900'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                }`}
              >
                <p className="font-bold">Balanced Whole-Unit</p>
                <p className="text-[11px] opacity-80 mt-0.5">
                  Remainder distributed to final hours (705 / 8 → 88×7 + 89)
                </p>
              </button>
              <button
                type="button"
                onClick={() => setMode('DECIMAL')}
                className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                  mode === 'DECIMAL'
                    ? 'border-navy-700 bg-navy-50 text-navy-900'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                }`}
              >
                <p className="font-bold">Decimal Hourly Target</p>
                <p className="text-[11px] opacity-80 mt-0.5">
                  Exact decimal per hour (705 / 8 → 88.125 each hour)
                </p>
              </button>
            </div>
          </div>

          {/* Line-wise Overtime (OT) Settings */}
          <div
            className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
              otHoursNum > 0
                ? 'border-amber-300 bg-amber-50/70'
                : 'border-slate-200 bg-slate-50/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                Line-wise Overtime (OT)
              </div>
              {otHoursNum > 0 && (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
                  +{otHoursNum} OT HR{otHoursNum > 1 ? 'S' : ''}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  OT Hours (0–8)
                </label>
                <input
                  type="number"
                  min="0"
                  max="8"
                  step="1"
                  value={otHours}
                  onChange={(e) => {
                    const hrs = e.target.value;
                    setOtHours(hrs);
                    if (Number(hrs) <= 0) setOtTarget('0');
                  }}
                  className="input-field py-1.5 text-sm font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  OT Target Units
                </label>
                <input
                  type="number"
                  min="0"
                  step={mode === 'DECIMAL' ? '0.001' : '1'}
                  disabled={otHoursNum <= 0}
                  value={otHoursNum > 0 ? otTarget : '0'}
                  onChange={(e) => setOtTarget(e.target.value)}
                  placeholder="e.g. 160"
                  className="input-field py-1.5 text-sm font-bold tabular-nums"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-600">
              {otHoursNum > 0
                ? `Adds OT1${otHoursNum > 1 ? `–OT${otHoursNum}` : ''} right after 5:00 PM for this line only.`
                : 'Leave OT Hours at 0 if this line has no overtime today.'}
            </p>
          </div>

          <div>
            <label className="label-text">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional order/style target note"
              className="input-field"
            />
          </div>

          <button type="submit" className="btn-primary w-full">
            <Save className="h-4 w-4" />
            {existingTarget ? 'Update Target Schedule' : 'Save Target Schedule'}
          </button>
        </form>

        {/* Live Calculation Preview */}
        <div className="card p-5 xl:col-span-2 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                Live Hourly Allocation Preview — {db.productionLines.find((l) => l.id === lineId)?.name}
              </h3>
              <p className="text-xs text-slate-500">
                Date: {selectedDate} • Shift: {shift.name}
              </p>
            </div>
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-800 tabular-nums">
              Total Distributed: {formatNumber(totalDistributed)}
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Hour</th>
                  <th className="table-th">Time Window</th>
                  <th className="table-th text-right">Hourly Target</th>
                  <th className="table-th text-right">Cumulative Target</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((row) => (
                  <tr
                    key={row.hourNo}
                    className={row.isOvertime ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-slate-50'}
                  >
                    <td className="table-td font-bold text-navy-900">
                      <span className="inline-flex items-center gap-1.5">
                        {row.label}
                        {row.isOvertime && (
                          <span className="rounded bg-amber-500 px-1.5 py-0 text-[9px] font-bold uppercase text-white">
                            OT
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="table-td text-slate-600 tabular-nums">
                      {formatTime12h(row.startTime)} – {formatTime12h(row.endTime)}
                    </td>
                    <td className="table-td text-right font-bold text-navy-900 tabular-nums">
                      {formatNumber(row.targetQty)}
                    </td>
                    <td className="table-td text-right font-medium text-slate-600 tabular-nums">
                      {formatNumber(row.cumulativeTarget)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Line-wise Overtime (OT) Overview Strip */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-navy-900">
              Line-wise Daily Target &amp; Overtime (OT) Overview — {selectedDate}
            </h3>
            <p className="text-xs text-slate-500">Click any line to quickly adjust its regular target or overtime hours</p>
          </div>
          <span className="text-xs font-bold text-amber-700">
            {
              db.dailyTargets.filter(
                (dt) => dt.productionDate === selectedDate && dt.shiftId === shift.id && (dt.otHours || 0) > 0,
              ).length
            }{' '}
            line(s) with OT
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 p-4">
          {db.productionLines.map((line) => {
            const dt = db.dailyTargets.find(
              (x) => x.productionDate === selectedDate && x.lineId === line.id && x.shiftId === shift.id,
            );
            const hasOt = (dt?.otHours || 0) > 0;
            return (
              <button
                key={line.id}
                type="button"
                onClick={() => {
                  setLineId(line.id);
                  setDailyTarget(String(dt?.dailyTarget ?? 0));
                  setOtHours(String(dt?.otHours ?? 0));
                  setOtTarget(String(dt?.otTarget ?? 0));
                  if (dt?.allocationMode) setMode(dt.allocationMode);
                  setNotes(dt?.notes ?? '');
                }}
                className={`rounded-xl border p-3 text-left transition-all ${
                  activeLineId === line.id
                    ? 'border-navy-900 ring-1 ring-navy-900 bg-navy-50/60'
                    : hasOt
                      ? 'border-amber-300 bg-amber-50/60 hover:border-amber-500'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-navy-900 truncate">{line.name}</span>
                  {hasOt && (
                    <span className="rounded bg-amber-500 px-1.5 py-0 text-[9px] font-bold text-white shrink-0">
                      +{dt!.otHours}h OT
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 tabular-nums mt-1">
                  Reg: <strong>{dt ? formatNumber(dt.dailyTarget) : '—'}</strong>
                </p>
                {hasOt && (
                  <p className="text-[11px] text-amber-800 font-semibold tabular-nums">
                    OT: +{formatNumber(dt?.otTarget ?? 0)}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
