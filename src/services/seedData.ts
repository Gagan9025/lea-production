import type {
  AuditLog,
  DailyTarget,
  DatabaseState,
  HourlyProduction,
  HourlyTarget,
  NotificationItem,
  Permission,
  ProductionApproval,
  ProductionLine,
  ProductionRevision,
  Role,
  Shift,
  ShortageReason,
  User,
  Zone,
} from '@/types/domain';
import {
  addDaysISO,
  calculateHourlyTargets,
  calculateProductionMetrics,
  formatSubmissionId,
  getTodayISO,
} from '@/lib/calculations';
import { PLANT_LINES, PLANT_ZONES } from '@/config/plantStructure';

export const DEFAULT_ROLES: Role[] = [
  {
    id: 'role-admin',
    code: 'ADMIN',
    name: 'Main Admin',
    description: 'Complete system control over users, zones, lines, shifts, targets, approvals, reports, and audit logs.',
  },
  {
    id: 'role-incharge',
    code: 'INCHARGE',
    name: 'Zone In-charge',
    description: 'Monitors all lines in assigned zone(s), tracks hourly zone subtotals & drop reasons, approves or rejects submissions.',
  },
  {
    id: 'role-superior',
    code: 'SUPERIOR',
    name: 'Line Supervisor',
    description: 'Assigned strictly to ONE specific production line to enter hourly production and mandatory drop/shortage reasons.',
  },
];

export const DEFAULT_PERMISSIONS: Permission[] = [
  { id: 'p-1', code: 'lines.manage', name: 'Manage Zones & Production Lines', category: 'ADMIN' },
  { id: 'p-2', code: 'users.manage', name: 'Manage User Accounts & Roles', category: 'ADMIN' },
  { id: 'p-3', code: 'shifts.manage', name: 'Configure Shifts & Hours', category: 'ADMIN' },
  { id: 'p-4', code: 'targets.manage', name: 'Configure Daily/Hourly Targets', category: 'ADMIN' },
  { id: 'p-5', code: 'production.view', name: 'View Production Records', category: 'PRODUCTION' },
  { id: 'p-6', code: 'production.edit', name: 'Enter & Submit Hourly Production', category: 'PRODUCTION' },
  { id: 'p-7', code: 'production.approve', name: 'Approve or Reject Submissions', category: 'WORKFLOW' },
  { id: 'p-8', code: 'production.override', name: 'Authorized Correction on Approved Records', category: 'WORKFLOW' },
  { id: 'p-9', code: 'reports.export', name: 'Export Excel & PDF Reports', category: 'REPORTS' },
  { id: 'p-10', code: 'audit.view', name: 'View Immutable Audit History', category: 'SECURITY' },
];

export const DEFAULT_SHORTAGE_REASONS: ShortageReason[] = [
  { id: 'sr-1', code: 'MACHINE_BREAKDOWN', name: 'Machine Breakdown', description: 'Unplanned equipment failure or mechanical downtime', isActive: true, sortOrder: 1 },
  { id: 'sr-2', code: 'MATERIAL_SHORTAGE', name: 'Material Shortage', description: 'Missing raw material, fabric, trim, or sub-assembly components', isActive: true, sortOrder: 2 },
  { id: 'sr-3', code: 'MANPOWER_SHORTAGE', name: 'Manpower Shortage', description: 'Operator absenteeism or unassigned station', isActive: true, sortOrder: 3 },
  { id: 'sr-4', code: 'QUALITY_ISSUES', name: 'Quality Issues', description: 'Defect stoppage, inspection hold, or specification variance', isActive: true, sortOrder: 4 },
  { id: 'sr-5', code: 'REWORK', name: 'Rework', description: 'Time diverted to correcting previously produced units', isActive: true, sortOrder: 5 },
  { id: 'sr-6', code: 'STYLE_CHANGEOVER', name: 'Style Changeover', description: 'Line setup, tooling change, or SKU transition', isActive: true, sortOrder: 6 },
  { id: 'sr-7', code: 'POWER_INTERRUPTION', name: 'Power Interruption', description: 'Electrical outage, voltage drop, or compressor loss', isActive: true, sortOrder: 7 },
  { id: 'sr-8', code: 'OTHER', name: 'Other', description: 'Other documented operational disruption', isActive: true, sortOrder: 8 },
];

export const DEFAULT_DAY_SHIFT_SLOTS = [
  { hourNo: 1, label: 'H1', startTime: '08:30', endTime: '09:30' },
  { hourNo: 2, label: 'H2', startTime: '09:30', endTime: '10:30' },
  { hourNo: 3, label: 'H3', startTime: '10:30', endTime: '11:30' },
  { hourNo: 4, label: 'H4', startTime: '11:30', endTime: '12:30' },
  { hourNo: 5, label: 'H5', startTime: '13:00', endTime: '14:00' },
  { hourNo: 6, label: 'H6', startTime: '14:00', endTime: '15:00' },
  { hourNo: 7, label: 'H7', startTime: '15:00', endTime: '16:00' },
  { hourNo: 8, label: 'H8', startTime: '16:00', endTime: '17:00' },
];

/**
 * Returns a clean, EMPTY operational database ready for manual data entry.
 * Keeps ONLY structural master config so the Main Admin can immediately log in:
 *   - 3 Roles (ADMIN, INCHARGE, SUPERIOR)
 *   - 10 Permissions
 *   - 8 Standard Drop / Shortage Reasons
 *   - 1 Working Hours Schedule (8:30 AM – 5:00 PM, Lunch 12:30 PM – 1:00 PM)
 *   - 1 Main Admin account (ADM-001 / Password@123)
 *
 * All zones, production lines, supervisors, in-charges, targets, production
 * records, approvals, revisions, audit logs, and notifications are EMPTY (0 rows).
 */
export function buildEmptyDatabase(): DatabaseState {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    roles: DEFAULT_ROLES,
    permissions: DEFAULT_PERMISSIONS,
    zones: [],
    users: [
      {
        id: 'u-admin',
        userCode: 'ADM-001',
        fullName: 'Main Admin',
        email: 'admin@prodtrack.local',
        password: 'Password@123',
        roleCode: 'ADMIN',
        accessLevel: 'VIEW_EDIT',
        canApprove: true,
        isActive: true,
        mustChangePassword: false,
        assignedLineIds: [],
        createdBy: 'SYSTEM',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    productionLines: [],
    shifts: [
      {
        id: 'shift-day',
        shiftCode: 'STD-01',
        name: 'Working Hours (8:30 AM – 5:00 PM)',
        startTime: '08:30',
        endTime: '17:00',
        breakLabel: 'Lunch Break',
        breakStart: '12:30',
        breakEnd: '13:00',
        totalHours: 8,
        hourSlots: DEFAULT_DAY_SHIFT_SLOTS,
        isDefault: true,
        isActive: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    dailyTargets: [],
    hourlyTargets: [],
    shortageReasons: DEFAULT_SHORTAGE_REASONS,
    hourlyProduction: [],
    productionApprovals: [],
    productionRevisions: [],
    auditLogs: [],
    notifications: [],
    submissionCounter: 1,
  };
}

export function buildSeedDatabase(): DatabaseState {
  const today = getTodayISO();
  const nowIso = new Date().toISOString();

  const zones: Zone[] = PLANT_ZONES.map((z) => ({
    ...z,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const productionLines: ProductionLine[] = PLANT_LINES.map(
    ({ defaultDailyTarget: _t, supervisorName: _s, ...line }) => ({
      ...line,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    }),
  );

  const shifts: Shift[] = [
    {
      id: 'shift-day',
      shiftCode: 'STD-01',
      name: 'Working Hours (8:30 AM – 5:00 PM)',
      startTime: '08:30',
      endTime: '17:00',
      breakLabel: 'Lunch Break',
      breakStart: '12:30',
      breakEnd: '13:00',
      totalHours: 8,
      hourSlots: DEFAULT_DAY_SHIFT_SLOTS,
      isDefault: true,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  // Auto-generate line ID lists per zone from plantStructure.ts
  const linesInZone = (zId: string) => PLANT_LINES.filter((l) => l.zoneId === zId).map((l) => l.id);

  // Main Admin + 3 Zone In-charges
  const users: User[] = [
    {
      id: 'u-admin',
      userCode: 'ADM-001',
      fullName: 'Arjun Mehta',
      email: 'admin@prodtrack.local',
      password: 'Password@123',
      roleCode: 'ADMIN',
      accessLevel: 'VIEW_EDIT',
      canApprove: true,
      isActive: true,
      mustChangePassword: false,
      assignedLineIds: productionLines.map((l) => l.id),
      lastLoginAt: nowIso,
      createdBy: 'SYSTEM',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'u-zic-1',
      userCode: 'ZIC-001',
      fullName: 'Priya Nair',
      email: 'priya.nair@prodtrack.local',
      password: 'Password@123',
      roleCode: 'INCHARGE',
      accessLevel: 'VIEW_EDIT',
      canApprove: true,
      isActive: true,
      mustChangePassword: false,
      assignedZoneIds: ['zone-1'],
      assignedLineIds: linesInZone('zone-1'),
      lastLoginAt: nowIso,
      createdBy: 'ADM-001',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'u-zic-2',
      userCode: 'ZIC-002',
      fullName: 'Vikram Singh',
      email: 'vikram.singh@prodtrack.local',
      password: 'Password@123',
      roleCode: 'INCHARGE',
      accessLevel: 'VIEW_EDIT',
      canApprove: true,
      isActive: true,
      mustChangePassword: false,
      assignedZoneIds: ['zone-2'],
      assignedLineIds: linesInZone('zone-2'),
      createdBy: 'ADM-001',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'u-zic-3',
      userCode: 'ZIC-003',
      fullName: 'Anitha Devi',
      email: 'anitha.devi@prodtrack.local',
      password: 'Password@123',
      roleCode: 'INCHARGE',
      accessLevel: 'VIEW_EDIT',
      canApprove: true,
      isActive: true,
      mustChangePassword: false,
      assignedZoneIds: ['zone-3'],
      assignedLineIds: linesInZone('zone-3'),
      createdBy: 'ADM-001',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  // 1 dedicated Line Supervisor per production line (strict 1-to-1)
  const lineSuperiorMap: Record<string, string> = {};
  PLANT_LINES.forEach((lineCfg, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    const supId = `u-ls-${idx + 1}`;
    const slug = lineCfg.supervisorName.toLowerCase().replace(/[^a-z0-9]+/g, '.');
    users.push({
      id: supId,
      userCode: `LS-${num}`,
      fullName: lineCfg.supervisorName,
      email: `${slug}@prodtrack.local`,
      password: 'Password@123',
      roleCode: 'SUPERIOR',
      accessLevel: 'VIEW_EDIT',
      canApprove: false,
      isActive: true,
      mustChangePassword: false,
      assignedLineIds: [lineCfg.id],
      lastLoginAt: idx === 0 ? nowIso : undefined,
      createdBy: 'ADM-001',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    lineSuperiorMap[lineCfg.id] = supId;
  });

  // View Only demo observer locked strictly to Line 1
  const viewOnlyCode = `LS-${String(PLANT_LINES.length + 1).padStart(3, '0')}`;
  users.push({
    id: `u-ls-view`,
    userCode: viewOnlyCode,
    fullName: 'Manoj Verma (View Only)',
    email: 'manoj.verma@prodtrack.local',
    password: 'Password@123',
    roleCode: 'SUPERIOR',
    accessLevel: 'VIEW_ONLY',
    canApprove: false,
    isActive: true,
    mustChangePassword: false,
    assignedLineIds: [PLANT_LINES[0].id],
    createdBy: 'ADM-001',
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const lineTargets: Record<string, number> = Object.fromEntries(
    PLANT_LINES.map((l) => [l.id, l.defaultDailyTarget]),
  );

  const zoneInchargeMap: Record<string, string> = {
    'zone-1': 'u-zic-1',
    'zone-2': 'u-zic-2',
    'zone-3': 'u-zic-3',
  };

  const dailyTargets: DailyTarget[] = [];
  const hourlyTargets: HourlyTarget[] = [];
  const hourlyProduction: HourlyProduction[] = [];
  const productionApprovals: ProductionApproval[] = [];
  const productionRevisions: ProductionRevision[] = [];
  const auditLogs: AuditLog[] = [];
  const notifications: NotificationItem[] = [];

  let subSeq = 1;
  const shift = shifts[0];

  const shortageSamples = [
    { reasonId: 'sr-1', remarks: 'Needle bar sensor tripped on station #4; maintenance replaced switch.' },
    { reasonId: 'sr-2', remarks: 'Trim batch #T-408 delayed from main warehouse by 22 minutes.' },
    { reasonId: 'sr-3', remarks: 'Two operators reallocated temporarily to cover urgent export line.' },
    { reasonId: 'sr-4', remarks: 'QC flagged seam tension variance; 14 pcs held for re-check.' },
    { reasonId: 'sr-6', remarks: 'Completed SKU-204 changeover and re-calibrated feeder guides.' },
    { reasonId: 'sr-5', remarks: 'Rework performed on collar alignment defects from previous batch.' },
    { reasonId: 'sr-7', remarks: 'Brief compressed-air pressure drop slowed pneumatic presses.' },
  ];

  const makeTs = (dateStr: string, hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    const [y, mo, d] = dateStr.split('-').map(Number);
    return new Date(y, mo - 1, d, h, m, 0).toISOString();
  };

  // Seed 4 historical days + today (lightweight for 15 lines in localStorage)
  for (let offset = -4; offset <= 0; offset++) {
    const dateStr = addDaysISO(today, offset);

    for (let li = 0; li < productionLines.length; li++) {
      const line = productionLines[li];
      const dtId = `dt-${dateStr}-${line.id}`;
      const dailyTargetVal = lineTargets[line.id];
      const computed = calculateHourlyTargets(dailyTargetVal, shift.hourSlots, 'WHOLE_BALANCED');
      const approverId = zoneInchargeMap[line.zoneId || 'zone-1'] || 'u-zic-1';
      const approverUser = users.find((u) => u.id === approverId)!;

      dailyTargets.push({
        id: dtId,
        productionDate: dateStr,
        lineId: line.id,
        shiftId: shift.id,
        dailyTarget: dailyTargetVal,
        totalHours: shift.totalHours,
        allocationMode: 'WHOLE_BALANCED',
        notes: line.id === 'line-1' ? 'Balanced whole-unit target (705 / 8 → 88×7 + 89)' : 'Standard shift target',
        createdBy: 'u-admin',
        updatedBy: 'u-admin',
        createdAt: makeTs(dateStr, '07:45'),
        updatedAt: makeTs(dateStr, '07:45'),
      });

      for (const ht of computed) {
        const htId = `ht-${dateStr}-${line.id}-h${ht.hourNo}`;
        hourlyTargets.push({
          id: htId,
          dailyTargetId: dtId,
          productionDate: dateStr,
          lineId: line.id,
          shiftId: shift.id,
          hourNo: ht.hourNo,
          hourLabel: ht.label,
          startTime: ht.startTime,
          endTime: ht.endTime,
          targetQty: ht.targetQty,
          cumulativeTarget: ht.cumulativeTarget,
        });

        let shouldCreate = false;
        let status: HourlyProduction['status'] = 'APPROVED';
        let actualQty = ht.targetQty;
        let reasonId: string | null = null;
        let remarks = '';
        let rejectionReason = '';
        let revisionNumber = 1;

        const seedHash = (offset + 10) * 31 + (li + 1) * 17 + ht.hourNo * 7;

        if (offset < 0) {
          shouldCreate = true;
          status = 'APPROVED';
          const mod = seedHash % 8;
          if (mod === 0 || mod === 1) {
            actualQty = Math.max(0, ht.targetQty - (4 + (seedHash % 12)));
            const sample = shortageSamples[seedHash % shortageSamples.length];
            reasonId = sample.reasonId;
            remarks = sample.remarks;
          } else if (mod === 2) {
            actualQty = ht.targetQty + (1 + (seedHash % 4));
            remarks = 'Smooth run with optimal line balancing.';
          } else {
            actualQty = ht.targetQty;
          }
        } else {
          // Today (offset === 0): rich live mix across all 3 zones, leaving H7/H8 on Line 1 unentered for testing
          if (line.id === 'line-1') {
            if (ht.hourNo <= 3) {
              shouldCreate = true;
              status = 'APPROVED';
              actualQty = ht.hourNo === 2 ? ht.targetQty - 7 : ht.hourNo === 3 ? ht.targetQty + 3 : ht.targetQty;
              if (actualQty < ht.targetQty) {
                reasonId = 'sr-2';
                remarks = 'Zipper lot arrived 12 minutes late from trim store; escalated to storekeeper.';
              }
            } else if (ht.hourNo === 4) {
              shouldCreate = true;
              status = 'PENDING_APPROVAL';
              actualQty = ht.targetQty - 5;
              reasonId = 'sr-1';
              remarks = 'Overlock machine #2 thread cutter jammed; technician adjusted timing.';
            } else if (ht.hourNo === 5) {
              shouldCreate = true;
              status = 'REJECTED';
              actualQty = ht.targetQty - 10;
              reasonId = 'sr-4';
              remarks = 'Temporary quality hold on panel shade mismatch.';
              rejectionReason = 'Please attach the exact batch lot number and number of rejected units before resubmission.';
            } else if (ht.hourNo === 6) {
              shouldCreate = true;
              status = 'RESUBMITTED';
              actualQty = ht.targetQty;
              revisionNumber = 2;
              remarks = 'Recounted finished bundle racks; confirmed 88 pcs passed final inline check.';
            }
          } else {
            // Other lines: H1–H3 approved, H4 pending on every 3rd line, realistic drops with exact reasons
            if (ht.hourNo <= 3) {
              shouldCreate = true;
              status = 'APPROVED';
              if ((li + ht.hourNo) % 4 === 0) {
                actualQty = Math.max(0, ht.targetQty - (4 + ((li + ht.hourNo) % 9)));
                const sample = shortageSamples[(li + ht.hourNo) % shortageSamples.length];
                reasonId = sample.reasonId;
                remarks = sample.remarks;
              } else if ((li + ht.hourNo) % 5 === 0) {
                actualQty = ht.targetQty + 2;
              } else {
                actualQty = ht.targetQty;
              }
            } else if (ht.hourNo === 4 && li % 3 === 0) {
              shouldCreate = true;
              status = 'PENDING_APPROVAL';
              actualQty = ht.targetQty - 6;
              const sample = shortageSamples[li % shortageSamples.length];
              reasonId = sample.reasonId;
              remarks = sample.remarks;
            }
          }
        }

        if (!shouldCreate) continue;

        const metrics = calculateProductionMetrics(ht.targetQty, actualQty);
        const superiorId = lineSuperiorMap[line.id];
        const superiorUser = users.find((u) => u.id === superiorId)!;
        const hpId = `hp-${dateStr}-${line.id}-h${ht.hourNo}`;
        const submissionId = formatSubmissionId(dateStr, line.lineCode, ht.hourNo, subSeq++);
        const submitTime = makeTs(dateStr, ht.endTime === '00:00' ? '23:55' : ht.endTime);
        const approveTime = new Date(new Date(submitTime).getTime() + 10 * 60000).toISOString();

        hourlyProduction.push({
          id: hpId,
          submissionId,
          hourlyTargetId: htId,
          productionDate: dateStr,
          lineId: line.id,
          shiftId: shift.id,
          hourNo: ht.hourNo,
          hourLabel: ht.label,
          targetQty: metrics.targetQty,
          actualQty: metrics.actualQty,
          shortageQty: metrics.shortageQty,
          excessQty: metrics.excessQty,
          achievementPct: metrics.achievementPct,
          shortageReasonId: reasonId,
          shortageRemarks: remarks,
          status,
          revisionNumber,
          isLocked: status === 'APPROVED',
          lineSuperiorId: superiorId,
          submittedAt: submitTime,
          approvedBy: status === 'APPROVED' ? approverId : null,
          approvedAt: status === 'APPROVED' ? approveTime : null,
          rejectionReason,
          createdBy: superiorId,
          updatedBy: status === 'APPROVED' || status === 'REJECTED' ? approverId : superiorId,
          createdAt: submitTime,
          updatedAt: status === 'APPROVED' || status === 'REJECTED' ? approveTime : submitTime,
        });

        // Keep approval/revision trail concise for historical days
        if (offset === 0) {
          productionApprovals.push({
            id: `pa-${submissionId}-1`,
            hourlyProductionId: hpId,
            submissionId,
            revisionNumber: 1,
            action: 'SUBMITTED',
            actorId: superiorUser.id,
            actorCode: superiorUser.userCode,
            actorName: superiorUser.fullName,
            actorRole: superiorUser.roleCode,
            previousStatus: 'NOT_SUBMITTED',
            newStatus: 'PENDING_APPROVAL',
            remarks: remarks || 'Production submitted on/above target.',
            createdAt: submitTime,
          });

          productionRevisions.push({
            id: `pr-${submissionId}-1`,
            hourlyProductionId: hpId,
            submissionId,
            revisionNumber: 1,
            action: 'SUBMITTED',
            targetQty: metrics.targetQty,
            previousActualQty: null,
            newActualQty: revisionNumber === 2 ? metrics.actualQty - 3 : metrics.actualQty,
            previousShortageReasonId: null,
            newShortageReasonId: revisionNumber === 2 ? 'sr-5' : reasonId,
            previousRemarks: '',
            newRemarks: revisionNumber === 2 ? 'Initial count prior to verifying bundle rack.' : remarks,
            previousStatus: 'NOT_SUBMITTED',
            newStatus: 'PENDING_APPROVAL',
            reasonForChange: 'Initial hourly submission',
            changedBy: superiorUser.id,
            changedByName: superiorUser.fullName,
            changedAt: submitTime,
          });

          if (status === 'APPROVED') {
            productionApprovals.push({
              id: `pa-${submissionId}-2`,
              hourlyProductionId: hpId,
              submissionId,
              revisionNumber: 1,
              action: 'APPROVED',
              actorId: approverUser.id,
              actorCode: approverUser.userCode,
              actorName: approverUser.fullName,
              actorRole: approverUser.roleCode,
              previousStatus: 'PENDING_APPROVAL',
              newStatus: 'APPROVED',
              remarks: 'Verified against end-of-line counter.',
              createdAt: approveTime,
            });
          } else if (status === 'REJECTED') {
            productionApprovals.push({
              id: `pa-${submissionId}-2`,
              hourlyProductionId: hpId,
              submissionId,
              revisionNumber: 1,
              action: 'REJECTED',
              actorId: approverUser.id,
              actorCode: approverUser.userCode,
              actorName: approverUser.fullName,
              actorRole: approverUser.roleCode,
              previousStatus: 'PENDING_APPROVAL',
              newStatus: 'REJECTED',
              remarks: rejectionReason,
              createdAt: approveTime,
            });
          } else if (status === 'RESUBMITTED') {
            const rejTime = new Date(new Date(submitTime).getTime() + 8 * 60000).toISOString();
            const resTime = new Date(new Date(submitTime).getTime() + 18 * 60000).toISOString();
            productionApprovals.push({
              id: `pa-${submissionId}-2`,
              hourlyProductionId: hpId,
              submissionId,
              revisionNumber: 1,
              action: 'REJECTED',
              actorId: approverUser.id,
              actorCode: approverUser.userCode,
              actorName: approverUser.fullName,
              actorRole: approverUser.roleCode,
              previousStatus: 'PENDING_APPROVAL',
              newStatus: 'REJECTED',
              remarks: 'Bundle rack #3 looked uncounted; please re-verify actual count.',
              createdAt: rejTime,
            });
            productionApprovals.push({
              id: `pa-${submissionId}-3`,
              hourlyProductionId: hpId,
              submissionId,
              revisionNumber: 2,
              action: 'RESUBMITTED',
              actorId: superiorUser.id,
              actorCode: superiorUser.userCode,
              actorName: superiorUser.fullName,
              actorRole: superiorUser.roleCode,
              previousStatus: 'REJECTED',
              newStatus: 'RESUBMITTED',
              remarks,
              createdAt: resTime,
            });
          }
        }
      }
    }
  }

  auditLogs.push(
    {
      id: 'aud-1',
      actorId: 'u-admin',
      actorCode: 'ADM-001',
      actorName: 'Arjun Mehta',
      actorRole: 'ADMIN',
      action: 'SYSTEM_INITIALIZED',
      entityType: 'SYSTEM',
      entityId: 'PRODTRACK-v1',
      lineId: null,
      details: `Initialized ${zones.length} zones (1–6, 7–10, 11–15), ${productionLines.length} lines, ${users.filter((u) => u.roleCode === 'SUPERIOR').length} line supervisors, and 3 zone in-charges.`,
      createdAt: makeTs(today, '07:40'),
    },
    {
      id: 'aud-2',
      actorId: 'u-admin',
      actorCode: 'ADM-001',
      actorName: 'Arjun Mehta',
      actorRole: 'ADMIN',
      action: 'TARGET_CONFIGURED',
      entityType: 'DAILY_TARGET',
      entityId: `dt-${today}-line-1`,
      lineId: 'line-1',
      details: 'Set Line 1 daily target to 705 units across 8 hours (WHOLE_BALANCED: H1–H7=88, H8=89).',
      createdAt: makeTs(today, '07:45'),
    },
  );

  notifications.push(
    {
      id: 'notif-1',
      userId: 'u-zic-1',
      title: 'Zone 1 Pending Approvals',
      message: 'Line 1 (H4, H6 Resubmitted) and Line 4 (H4) in Zone 1 are awaiting your review.',
      type: 'SUBMITTED',
      entityType: 'APPROVAL_QUEUE',
      entityId: 'queue',
      lineId: 'line-1',
      isRead: false,
      createdAt: makeTs(today, '15:05'),
    },
    {
      id: 'notif-2',
      userId: 'u-zic-2',
      title: 'Zone 2 Pending Approvals',
      message: 'Line 7 (H4) and Line 10 (H4) in Zone 2 are awaiting your review.',
      type: 'SUBMITTED',
      entityType: 'APPROVAL_QUEUE',
      entityId: 'queue',
      lineId: 'line-7',
      isRead: false,
      createdAt: makeTs(today, '15:10'),
    },
    {
      id: 'notif-3',
      userId: 'u-zic-3',
      title: 'Zone 3 Pending Approval',
      message: 'Line 13 (H4) in Zone 3 is awaiting your review.',
      type: 'SUBMITTED',
      entityType: 'APPROVAL_QUEUE',
      entityId: 'queue',
      lineId: 'line-13',
      isRead: false,
      createdAt: makeTs(today, '15:12'),
    },
    {
      id: 'notif-4',
      userId: 'u-ls-1',
      title: 'Line 1 H5 Rejected — Action Required',
      message: 'Priya Nair rejected H5: "Please attach the exact batch lot number and number of rejected units before resubmission."',
      type: 'REJECTED',
      entityType: 'HOURLY_PRODUCTION',
      entityId: `hp-${today}-line-1-h5`,
      lineId: 'line-1',
      isRead: false,
      createdAt: makeTs(today, '14:12'),
    },
  );

  return {
    version: 1,
    roles: DEFAULT_ROLES,
    permissions: DEFAULT_PERMISSIONS,
    zones,
    users,
    productionLines,
    shifts,
    dailyTargets,
    hourlyTargets,
    shortageReasons: DEFAULT_SHORTAGE_REASONS,
    hourlyProduction,
    productionApprovals,
    productionRevisions,
    auditLogs,
    notifications,
    submissionCounter: subSeq,
  };
}
